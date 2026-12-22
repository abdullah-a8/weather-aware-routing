import { act, screen, waitFor, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiError, mockApi } from "./test/api";
import scenarios from "./test/fixtures/scenarios.json";
import wyomingCorridor from "./test/fixtures/wyoming-high-wind.corridor.json";
import wyomingPlan from "./test/fixtures/wyoming-high-wind.plan.json";
import { fillTrip, placeSuggestions } from "./test/places";
import { renderApp } from "./test/render-app";

vi.mock("@/components/ui/map", () => import("./test/map-mock"));
vi.mock("./devtools", () => ({ default: () => null }));

type Handler = (body: unknown) => Response | Promise<Response>;

async function renderPlanner(
	onPlan: Handler,
	onScenarioPlan: (slug: string, body: unknown) => Response = () =>
		Response.json({}),
	initialPath = "/",
) {
	const { fetchMock } = mockApi(({ method, path, search, body }) => {
		if (path === "/api/plans" && method === "POST") return onPlan(body);
		if (path === "/api/scenarios") return Response.json(scenarios);
		if (path.endsWith("/corridor")) return Response.json(wyomingCorridor);
		if (path === "/api/plans/pln_wy") return Response.json(wyomingPlan);
		const replay = path.match(/^\/api\/scenarios\/([^/]+)\/plans$/);
		if (replay && method === "POST") return onScenarioPlan(replay[1], body);
		if (path === "/api/places/suggest")
			return placeSuggestions(search.get("q") ?? "");
		return Response.json({});
	});

	const app = await renderApp(initialPath);
	return { ...app, fetchMock };
}

/** Opens the recorded storms from their button in the trip card. */
async function openStorms(user: ReturnType<typeof userEvent.setup>) {
	await user.click(
		await screen.findByRole("button", { name: "Recorded storms" }),
	);
}

async function planTrip(user: ReturnType<typeof userEvent.setup>) {
	await screen.findByRole("combobox", { name: "Origin" });
	await fillTrip(user, { from: "Denver", to: "Salt Lake City", load: "42000" });
	await user.click(screen.getByRole("button", { name: "Plan routes" }));
}

/** A screen of `width` px whose media queries follow it as it is resized. */
function screenOf(width: number) {
	let current = width;
	const listeners = new Set<() => void>();
	vi.stubGlobal("matchMedia", (query: string) => ({
		get matches() {
			const [, side, size, unit] =
				/\((min|max)-width: (\d+)(px|rem)\)/.exec(query) ?? [];
			if (!side) return false;
			const px = Number(size) * (unit === "rem" ? 16 : 1);
			return side === "min" ? current >= px : current <= px;
		},
		addEventListener: (_: string, listener: () => void) =>
			listeners.add(listener),
		removeEventListener: (_: string, listener: () => void) =>
			listeners.delete(listener),
	}));
	return {
		resizeTo(next: number) {
			act(() => {
				current = next;
				for (const listener of [...listeners]) listener();
			});
		},
	};
}

/** The trip panel's controls, by name, in Tab order. */
const tabStops = () =>
	[
		...screen
			.getByRole("region", { name: "Trip" })
			.querySelectorAll<HTMLElement>("a, button, input"),
	]
		.filter((control) => control.tabIndex >= 0 && !control.ariaHidden)
		.map(
			(control) =>
				control.getAttribute("aria-label") ??
				(control as HTMLInputElement).labels?.[0]?.textContent ??
				control.textContent,
		);

afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe("Planner", () => {
	it("leads the trip panel with the brand mark, which goes home, and no header bar", async () => {
		await renderPlanner(() => Response.json({}));

		const panel = await screen.findByRole("region", { name: "Trip" });
		const home = within(panel).getByRole("link", {
			name: "Weather-Aware Routing",
		});
		expect(home).toHaveAttribute("href", "/");
		// The only way home: no header bar repeats it.
		expect(
			screen.getAllByRole("link", { name: "Weather-Aware Routing" }),
		).toHaveLength(1);
	});

	it("spells the app's name out beside the mark in the card, but keeps it in a tooltip in the top bar", async () => {
		const wide = screenOf(1023);
		const { user } = await renderPlanner(() => Response.json({}));
		const mark = { name: "Weather-Aware Routing" };
		expect(await screen.findByRole("link", mark)).toHaveTextContent(
			"Weather-Aware Routing",
		);

		wide.resizeTo(1024);

		expect(screen.queryByText("Weather-Aware Routing")).toBeNull();
		await user.hover(screen.getByRole("link", mark));
		expect(await screen.findByText("Weather-Aware Routing")).toBeVisible();
	});

	it("names the page for screen readers only, with no explainer", async () => {
		await renderPlanner(() => Response.json({}));

		const title = await screen.findByRole("heading", {
			level: 1,
			name: "Plan a trip",
		});
		expect(title).toHaveClass("sr-only");
		expect(screen.queryByText(/Compare three routes/)).toBeNull();
	});

	it("shows the chosen places on the map", async () => {
		const { user } = await renderPlanner(() => Response.json({}));

		await screen.findByRole("combobox", { name: "Origin" });
		await fillTrip(user, { from: "Chicago", to: "Dallas", load: "28000" });

		const labels = screen.getAllByTestId("marker-label");
		expect(labels.map((label) => label.textContent)).toEqual([
			"Chicago, IL",
			"Dallas, TX",
		]);
	});

	it("creates a Plan and opens it", async () => {
		let sent: unknown;
		const { router, user } = await renderPlanner((body) => {
			sent = body;
			return Response.json({ ...wyomingPlan, id: "pln_1" }, { status: 201 });
		});

		await planTrip(user);

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/plan/pln_1"),
		);
		// The created Plan was seeded into the cache: no loading state, no refetch.
		expect(
			await screen.findByRole("heading", { level: 1, name: /Denver, CO/ }),
		).toBeInTheDocument();
		expect(sent).toMatchObject({
			origin: { label: "Denver, CO" },
			destination: { label: "Salt Lake City, UT" },
			load_weight_lb: 42_000,
		});
		// The API rejects any field it does not document.
		expect(Object.keys(sent as object).sort()).toEqual([
			"departure_time",
			"destination",
			"hours_of_service",
			"load_weight_lb",
			"origin",
			"sampling_interval_mi",
			"tare_weight_lb",
		]);
	});

	it("shows what it is doing in place of the button while the Plan is built", async () => {
		const { user } = await renderPlanner(() => new Promise<Response>(() => {}));

		await planTrip(user);

		expect(await screen.findByRole("status")).toHaveTextContent(
			"Finding routes",
		);
		expect(screen.queryByRole("button", { name: "Plan routes" })).toBeNull();
		expect(screen.getByRole("combobox", { name: "Origin" })).toBeDisabled();
		expect(screen.getByRole("textbox", { name: "Load Weight" })).toBeDisabled();
	});

	it("reports a rate limit in a toast, not in the trip card", async () => {
		const { user } = await renderPlanner(() =>
			Response.json(
				{ code: "rate_limited", message: "Too many requests." },
				{ status: 429, headers: { "Retry-After": "40" } },
			),
		);

		await planTrip(user);

		const toast = (await screen.findByText("Too many requests")).closest(
			"[data-sonner-toast]",
		);
		expect(toast).toHaveTextContent("Try again in 40 seconds.");
		const card = screen.getByRole("region", { name: "Trip" });
		expect(within(card).queryByRole("alert")).toBeNull();
		expect(within(card).queryByText("Too many requests")).toBeNull();
	});

	it("marks the field the API rejected", async () => {
		const { user } = await renderPlanner(() =>
			Response.json(
				{
					code: "validation_error",
					message: "Load Weight exceeds this route's limit.",
					field: "load_weight_lb",
				},
				{ status: 422 },
			),
		);

		await planTrip(user);

		const input = screen.getByRole("textbox", { name: "Load Weight" });
		await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
		expect(input).toHaveAccessibleDescription(
			expect.stringContaining("Load Weight exceeds this route's limit."),
		);
		expect(
			await screen.findByText("Check the highlighted field"),
		).toBeInTheDocument();
	});

	it("marks a Departure Time the Origin's clocks skip in spring", async () => {
		const { user } = await renderPlanner(() =>
			apiError(
				422,
				"validation_error",
				"2:30 AM does not exist in Denver on this date: the clocks skip it.",
				{ field: "departure_time" },
			),
		);

		await planTrip(user);

		const input = screen.getByLabelText("Departure Time");
		await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
		expect(input).toHaveAccessibleDescription(
			expect.stringContaining("the clocks skip it"),
		);
	});

	it("lists the recorded storms behind one button", async () => {
		const { user } = await renderPlanner(() => Response.json({}));
		const button = await screen.findByRole("button", {
			name: "Recorded storms",
		});
		await user.hover(button);
		expect(
			await screen.findByText("Recorded storms", {
				selector: "[data-slot=tooltip-content]",
			}),
		).toBeVisible();

		await user.click(button);

		const list = await screen.findByRole("list", { name: "Recorded storms" });
		const wyoming = await within(list).findByRole("button", {
			name: /High wind on I-80 in southern Wyoming/,
		});
		expect(within(wyoming).getByText("12 Mar 2026")).toBeVisible();
		// The list is named Recorded storms: no row says it again.
		expect(list).not.toHaveTextContent("Recorded storm");
		expect(wyoming).toHaveAccessibleDescription(
			expect.stringContaining("Denver to Salt Lake City"),
		);
	});

	it("says when the recorded storms can't be loaded", async () => {
		mockApi(({ path }) =>
			path === "/api/scenarios"
				? apiError(503, "http_503", "Service Unavailable")
				: Response.json({ suggestions: [] }),
		);
		const { user } = await renderApp("/");

		await openStorms(user);

		expect(
			await screen.findByText("Recorded storms can't be loaded"),
		).toBeVisible();
	});

	it("replays a Scenario in one click and opens its Plan", async () => {
		let replayed: string | undefined;
		const { router, user } = await renderPlanner(
			() => Response.json({}),
			(slug) => {
				replayed = slug;
				return Response.json(
					{ ...wyomingPlan, id: "pln_storm" },
					{ status: 201 },
				);
			},
		);

		await openStorms(user);
		await user.click(
			await screen.findByRole("button", { name: /Hurricane Francine/ }),
		);

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/plan/pln_storm"),
		);
		expect(replayed).toBe("hurricane-francine-rain");
	});

	it("replays a Scenario with the form's Sampling Interval and Hours of Service", async () => {
		let sent: unknown;
		const { router, user } = await renderPlanner(
			() => Response.json({}),
			(_slug, body) => {
				sent = body;
				return Response.json(
					{ ...wyomingPlan, id: "pln_storm" },
					{ status: 201 },
				);
			},
		);

		await user.click(
			await screen.findByRole("button", { name: "Trip settings" }),
		);
		await user.click(screen.getByRole("button", { name: "10 mi" }));
		await user.click(screen.getByRole("switch", { name: "Hours of service" }));
		await openStorms(user);
		await user.click(
			await screen.findByRole("button", { name: /High wind on I-80/ }),
		);

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/plan/pln_storm"),
		);
		expect(sent).toEqual({ sampling_interval_mi: 10, hours_of_service: false });
	});

	it("explains why a Scenario could not be replayed", async () => {
		const { user } = await renderPlanner(
			() => Response.json({}),
			() =>
				apiError(429, "rate_limited", "Too many requests.", {
					headers: { "Retry-After": "12" },
				}),
		);

		await openStorms(user);
		await user.click(
			await screen.findByRole("button", { name: /Hurricane Francine/ }),
		);

		expect(await screen.findByText("Too many requests")).toBeInTheDocument();
	});

	it("starts a new trip from the Trip of the Plan it came back from", async () => {
		await renderPlanner(() => Response.json({}), undefined, "/?from=pln_wy");

		const origin = await screen.findByRole("combobox", { name: "Origin" });
		await waitFor(() => expect(origin).toHaveValue("Denver, CO"));
		expect(screen.getByRole("combobox", { name: "Destination" })).toHaveValue(
			"Salt Lake City, UT",
		);
		expect(screen.getByRole("textbox", { name: "Load Weight" })).toHaveValue(
			"45,000",
		);
	});

	it("names the departure day as it is at the Plan's Origin, by date once the Origin changes", async () => {
		const browserZone = process.env.TZ;
		process.env.TZ = "America/New_York";
		// Noon on 21 Dec in New York, 10:00 in Denver.
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(Date.UTC(2026, 11, 21, 17, 0)));
		try {
			const { user } = await renderPlanner(
				() => Response.json({}),
				undefined,
				"/?from=pln_wy",
			);
			const departs = screen.getByRole("combobox", {
				name: "Departure Time",
			});
			await waitFor(() =>
				expect(screen.getByRole("combobox", { name: "Origin" })).toHaveValue(
					"Denver, CO",
				),
			);
			// The Plan's Trip says the Origin is in America/Denver.
			expect(departs).toHaveTextContent("Tomorrow, 8:00 AM");

			await user.click(
				screen.getByRole("button", { name: "Swap Origin and Destination" }),
			);
			expect(departs).toHaveTextContent("Tue 22 Dec, 8:00 AM");
		} finally {
			vi.useRealTimers();
			process.env.TZ = browserZone;
		}
	});

	it("lays the trip out from left to right in the top bar from 1024 px up, and as a card below", async () => {
		const wide = screenOf(1024);
		await renderPlanner(() => Response.json({}));
		await screen.findByRole("combobox", { name: "Origin" });

		expect(tabStops()).toEqual([
			"Weather-Aware Routing",
			"Origin",
			"Swap Origin and Destination",
			"Destination",
			"Departure Time",
			"Load Weight",
			"Plan routes",
			"Recorded storms",
			"Trip settings",
		]);

		wide.resizeTo(1023);
		expect(tabStops()).toEqual([
			"Weather-Aware Routing",
			"Recorded storms",
			"Trip settings",
			"Origin",
			"Swap Origin and Destination",
			"Destination",
			"Departure Time",
			"Load Weight",
			"Plan routes",
		]);
	});

	it("keeps everything typed, a half-typed place too, as the window crosses 1024 px either way", async () => {
		const wide = screenOf(1440);
		const { user } = await renderPlanner(() => Response.json({}));
		const origin = await screen.findByRole("combobox", { name: "Origin" });
		const load = screen.getByRole("textbox", { name: "Load Weight" });
		await user.type(load, "42k");
		// The open list hides the rest of the form from screen readers.
		await user.type(origin, "Den{Escape}");

		for (const width of [900, 1440]) {
			wide.resizeTo(width);
			expect(screen.getByRole("combobox", { name: "Origin" })).toBe(origin);
			expect(origin).toHaveValue("Den");
			expect(screen.getByRole("textbox", { name: "Load Weight" })).toBe(load);
			expect(load).toHaveValue("42k");
		}
	});
});
