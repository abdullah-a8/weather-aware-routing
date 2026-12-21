import { act, screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { toast } from "sonner";
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { Plan } from "@/api/types";
import { apiError, mockApi } from "@/test/api";
import wyomingCorridor from "@/test/fixtures/wyoming-high-wind.corridor.json";
import { renderApp } from "@/test/render-app";
import { FRANCINE, LIVE, renderPlan, WYOMING } from "@/test/render-plan";

vi.mock("@/components/ui/map", () => import("@/test/map-mock"));
vi.mock("@/devtools", () => ({ default: () => null }));

/** Opens the Plan's ⋯ menu and returns it. */
async function openMenu(user: UserEvent) {
	await user.click(await screen.findByRole("button", { name: "More" }));
	return within(await screen.findByRole("menu"));
}

/** A toast on screen, by its title. */
const toastWith = async (title: string) =>
	(await screen.findByText(title)).closest("[data-sonner-toast]");

afterEach(() => {
	act(() => toast.dismiss());
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe("Plan view", () => {
	it("shows the brand mark at the top of the Plan panel, leading home", async () => {
		await renderPlan(`/plan/${WYOMING.id}`);

		const panel = await screen.findByRole("region", { name: "Plan" });
		expect(
			within(panel).getByRole("link", { name: "Weather-Aware Routing" }),
		).toHaveAttribute("href", "/");
		// The only way home: no header bar repeats it.
		expect(
			screen.getAllByRole("link", { name: "Weather-Aware Routing" }),
		).toHaveLength(1);
	});

	it("shows the Trip, the Scenario it replays and why the Recommendation won", async () => {
		await renderPlan(`/plan/${WYOMING.id}`);

		const heading = await screen.findByRole("heading", { level: 1 });
		expect(heading).toHaveTextContent("Denver, CO");
		expect(heading).toHaveTextContent("Salt Lake City, UT");
		// Each line's facts are set apart by a drawn dot, read as " · ".
		expect(
			screen.getByRole("button", {
				name: "Thu 12 Mar, 8:00 AM MDT · 45,000 lb",
			}),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Recorded storm · 12 Mar 2026" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("region", { name: "Recommendation" }),
			// Route names keep together with a non-breaking hyphen.
		).toHaveTextContent("Avoids 75 mi of No Travel on I\u201180 W · +40 min");
		expect(document.title).toBe(
			"Denver, CO → Salt Lake City, UT · Weather-Aware Routing",
		);
	});

	it("sums up the Trip in one row, the rest of it in a tooltip", async () => {
		const { user } = await renderPlan(`/plan/${WYOMING.id}`);
		const heading = await screen.findByRole("heading", { level: 1 });
		expect(heading).toHaveAccessibleName("Denver, CO to Salt Lake City, UT");
		// Arriving on a Plan lands focus on its name.
		expect(heading).toHaveFocus();

		const line = screen.getByRole("button", {
			name: "Thu 12 Mar, 8:00 AM MDT · 45,000 lb",
		});
		expect(line).toHaveAccessibleDescription(
			"Gross weight 80,000 lb Sampling interval 25 mi Hours of service On",
		);
		await user.hover(line);

		const tip = await waitFor(() => {
			const popup = document.querySelector("[data-slot=tooltip-content]");
			expect(popup).not.toBeNull();
			return popup as HTMLElement;
		});
		expect(tip).toHaveTextContent("Gross weight80,000 lb");
		expect(tip).toHaveTextContent("Sampling interval25 mi");
		expect(tip).toHaveTextContent("Hours of serviceOn");
		// A recorded forecast has no fetch time to give.
		expect(tip).not.toHaveTextContent("Forecast from");
	});

	it("edits the Trip from the summary, starting the planner from this Plan", async () => {
		await renderPlan(`/plan/${WYOMING.id}`);
		await screen.findByRole("heading", { level: 1 });

		expect(screen.getByRole("link", { name: "Edit trip" })).toHaveAttribute(
			"href",
			`/?from=${WYOMING.id}`,
		);
		expect(
			screen.queryByRole("link", { name: "New trip" }),
		).not.toBeInTheDocument();
	});

	it("offers only Copy link in a Scenario Plan's menu: a recorded forecast can't be refreshed", async () => {
		const { user } = await renderPlan(`/plan/${WYOMING.id}`);

		const menu = await openMenu(user);

		expect(menu.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
			"Copy link",
		]);
		expect(menu.queryByText(/^Forecast from/)).not.toBeInTheDocument();
	});

	it("offers Copy link and Refresh forecast in a live Plan's menu, with when its forecast is from", async () => {
		const { user } = await renderPlan("/plan/live");

		const menu = await openMenu(user);

		expect(menu.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
			"Copy link",
			"Refresh forecast",
		]);
		expect(menu.getByText(/^Forecast from /)).toBeInTheDocument();
	});

	// user-event stands in its own clipboard for the browser's.
	it("copies the Plan's link and says so in a toast", async () => {
		const { user } = await renderPlan(`/plan/${WYOMING.id}?route=route-3`);

		await openMenu(user);
		await user.click(screen.getByRole("menuitem", { name: "Copy link" }));

		expect(await toastWith("Link copied")).toHaveTextContent(/^Link copied$/);
		await expect(navigator.clipboard.readText()).resolves.toBe(
			`${window.location.origin}/plan/${WYOMING.id}?route=route-3`,
		);
		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
	});

	it("says where to copy the link from when the clipboard refuses", async () => {
		const { user } = await renderPlan(`/plan/${WYOMING.id}`);
		vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
			new Error("denied"),
		);

		await openMenu(user);
		await user.click(screen.getByRole("menuitem", { name: "Copy link" }));

		expect(await toastWith("Couldn't copy the link")).toHaveTextContent(
			"Copy it from the address bar.",
		);
	});

	it("marks a Detour Route", async () => {
		await renderPlan(`/plan/${FRANCINE.id}`);
		await screen.findByRole("heading", { level: 1 });

		expect(
			screen.getByRole("article", { name: /Detour via Lecompte, LA/ }),
		).toHaveTextContent("Detour");
	});

	it("warns when no Route is safe", async () => {
		const unsafe: Plan = { ...LIVE, id: "unsafe", no_safe_route: true };
		await renderPlan("/plan/unsafe", ({ path }) =>
			path === "/api/plans/unsafe" ? Response.json(unsafe) : undefined,
		);

		const banner = await screen.findByRole("alert");
		expect(
			within(banner).getByText("No safe route at this time"),
		).toBeInTheDocument();
		expect(banner).toHaveTextContent(
			/^No safe route at this timeEvery route has No Travel miles\.Try a later departure$/,
		);
		// Back to the planner with this Trip, to pick a later Departure Time.
		expect(
			within(banner).getByRole("link", { name: "Try a later departure" }),
		).toHaveAttribute("href", "/?from=unsafe");
		// Above the Routes.
		expect(
			banner.compareDocumentPosition(
				screen.getByRole("region", { name: "Routes" }),
			) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("has no No Safe Route banner when a Route is safe", async () => {
		await renderPlan("/plan/live");

		await screen.findByRole("heading", { level: 1, name: /Denver, CO/ });
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("marks a recorded storm with a chip that says what it replays", async () => {
		const { user } = await renderPlan(`/plan/${WYOMING.id}`);
		const chips = within(
			await screen.findByRole("list", { name: "Plan status" }),
		);

		const chip = chips.getByRole("button", {
			name: "Recorded storm · 12 Mar 2026",
		});
		expect(chip).toHaveAccessibleDescription(
			"High wind on I-80 in southern Wyoming. A replay of the forecast recorded then, not today's weather",
		);
		await user.hover(chip);
		await waitFor(() =>
			expect(
				document.querySelector("[data-slot=tooltip-content]"),
			).toHaveTextContent(
				"High wind on I-80 in southern Wyoming. A replay of the forecast recorded then, not today's weather",
			),
		);
	});

	it.each([
		{ status: "partial", chip: "Partial forecast" },
		{ status: "unavailable", chip: "No forecast" },
	] as const)("marks a $status forecast with a chip: $chip", async ({
		status,
		chip,
	}) => {
		const blind: Plan = { ...LIVE, id: "blind", forecast_status: status };
		await renderPlan("/plan/blind", ({ path }) =>
			path === "/api/plans/blind" ? Response.json(blind) : undefined,
		);

		const chips = within(
			await screen.findByRole("list", { name: "Plan status" }),
		);
		expect(
			chips.getByRole("button", { name: chip }),
		).toHaveAccessibleDescription(
			/^Grey on the map and counted as Unknown, never as Low/,
		);
		// The long explanation is gone from the panel.
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("keys the heatmap's grey as Unknown on the forecast bar's colour strip", async () => {
		await renderPlan(`/plan/${WYOMING.id}`);

		const bar = await screen.findByRole("group", { name: "Forecast controls" });
		const scale = within(bar).getByRole("region", {
			name: "Heatmap: Risk for this load",
		});
		expect(
			within(scale).getByRole("img", { name: "Unknown" }),
		).toBeInTheDocument();
		// No legend card over the map any more.
		expect(screen.queryByText("Legend")).not.toBeInTheDocument();
	});

	describe("Forecast from", () => {
		const zoneBefore = process.env.TZ;
		beforeAll(() => {
			process.env.TZ = "UTC";
		});
		afterAll(() => {
			process.env.TZ = zoneBefore;
		});

		const served = (plan: Plan) =>
			renderPlan(`/plan/${plan.id}`, ({ path }) =>
				path === `/api/plans/${plan.id}` ? Response.json(plan) : undefined,
			);

		it("dates a live Plan's forecast by when it was fetched, not when the Plan was built", async () => {
			const { user } = await served({
				...LIVE,
				id: "fetched",
				created_at: "2026-12-21T10:30:00Z",
				forecast_fetched_at: "2026-12-21T09:15:00Z",
			});

			const menu = await openMenu(user);
			expect(menu.getByText(/^Forecast from/)).toHaveTextContent(
				"Forecast from Mon 21 Dec, 9:15 AM UTC",
			);
		});

		it("gives the forecast's date in the summary's tooltip too", async () => {
			const { user } = await served({
				...LIVE,
				id: "fetched",
				created_at: "2026-12-21T10:30:00Z",
				forecast_fetched_at: "2026-12-21T09:15:00Z",
			});

			await user.hover(
				await screen.findByRole("button", { name: /45,000 lb$/ }),
			);

			await waitFor(() =>
				expect(
					document.querySelector("[data-slot=tooltip-content]"),
				).toHaveTextContent("Forecast from Mon 21 Dec, 9:15 AM UTC"),
			);
		});

		it("falls back to when the Plan was built if the fetch time is unknown", async () => {
			const { user } = await served({
				...LIVE,
				id: "older",
				created_at: "2026-12-21T10:30:00Z",
				forecast_fetched_at: null,
			});

			const menu = await openMenu(user);
			expect(menu.getByText(/^Forecast from/)).toHaveTextContent(
				"Forecast from Mon 21 Dec, 10:30 AM UTC",
			);
		});

		it("says no forecast was available instead of dating one the Plan never had", async () => {
			const { user } = await served({
				...LIVE,
				id: "outage",
				created_at: "2026-12-21T10:30:00Z",
				forecast_fetched_at: null,
				forecast_status: "unavailable",
			});

			const menu = await openMenu(user);
			expect(menu.getByText(/^No forecast was available/)).toHaveTextContent(
				"No forecast was available · Mon 21 Dec, 10:30 AM UTC",
			);
			expect(menu.queryByText(/^Forecast from/)).not.toBeInTheDocument();
		});
	});

	it("has no status chips on a live Plan whose every Checkpoint has a forecast", async () => {
		await renderPlan("/plan/live");

		await screen.findByRole("heading", { level: 1, name: /Denver, CO/ });
		expect(
			screen.queryByRole("list", { name: "Plan status" }),
		).not.toBeInTheDocument();
		expect(screen.queryByText(/no forecast/i)).not.toBeInTheDocument();
	});
});

describe("Plan view states", () => {
	it("says so when no Plan has the link", async () => {
		await renderPlan("/plan/nope");

		expect(
			await screen.findByRole("heading", { level: 1, name: "Plan not found" }),
		).toBeInTheDocument();
		expect(
			screen.getByText("Check the link, or plan the trip again."),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Weather-Aware Routing" }),
		).toHaveAttribute("href", "/");
		expect(screen.getByRole("link", { name: "Plan a trip" })).toHaveAttribute(
			"href",
			"/",
		);
	});

	it("keeps the Plan's shape while it loads: its summary row and three cards", async () => {
		mockApi(() => new Promise<Response>(() => {}));
		await renderApp(`/plan/${WYOMING.id}`);

		const panel = await screen.findByRole("region", { name: "Plan" });
		expect(within(panel).getByRole("status")).toHaveTextContent(
			"Loading the Plan…",
		);
		expect(
			within(panel).getByRole("link", { name: "Weather-Aware Routing" }),
		).toBeInTheDocument();
		expect(panel.querySelectorAll("[data-skeleton=route-card]")).toHaveLength(
			3,
		);
	});

	it("offers to try again when the Plan can't be loaded", {
		timeout: 10_000,
	}, async () => {
		let fail = true;
		const { user } = await renderPlan(`/plan/${WYOMING.id}`, ({ path }) =>
			path === `/api/plans/${WYOMING.id}` && fail
				? apiError(500, "internal_error", "Boom.")
				: undefined,
		);

		// A server error is retried twice (1 s, then 2 s) before giving up.
		await screen.findByRole(
			"heading",
			{ name: "Couldn't load this Plan" },
			{ timeout: 5000 },
		);
		expect(
			screen.getByText("Check your connection and try again."),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Plan a trip" })).toHaveAttribute(
			"href",
			"/",
		);
		fail = false;
		await user.click(screen.getByRole("button", { name: "Try again" }));

		expect(
			await screen.findByRole("heading", { level: 1, name: /Denver, CO/ }),
		).toBeInTheDocument();
	});

	it("says when the Corridor has no forecast for the hour in view", async () => {
		const blank = {
			...wyomingCorridor,
			cells: wyomingCorridor.cells.map((c) => ({
				...c,
				wind_mph: c.wind_mph.map(() => null),
				gust_mph: c.gust_mph.map(() => null),
				rain_in_per_h: c.rain_in_per_h.map(() => null),
				snow_in_per_h: c.snow_in_per_h.map(() => null),
				level: c.level.map(() => null),
			})),
		};
		await renderPlan(`/plan/${WYOMING.id}`, ({ path }) =>
			path.endsWith("/corridor") ? Response.json(blank) : undefined,
		);

		expect(
			await screen.findByText("No data for this hour"),
		).toBeInTheDocument();
	});

	it("says Corridor weather is unavailable when the Corridor has no cells, and keeps the slider", async () => {
		await renderPlan(`/plan/${WYOMING.id}`, ({ path }) =>
			path.endsWith("/corridor")
				? Response.json({ ...wyomingCorridor, cells: [] })
				: undefined,
		);

		expect(
			await screen.findByText("No weather layer for this Plan"),
		).toBeInTheDocument();
		const layers = screen.getByRole("group", { name: "Heatmap layer" });
		for (const layer of within(layers).getAllByRole("button"))
			expect(layer).toBeDisabled();
		expect(screen.getByRole("slider", { name: "Forecast Hour" })).toBeEnabled();
		expect(screen.getAllByRole("article")).toHaveLength(3);
	});

	it("explains that Corridor weather is missing but keeps the Plan", async () => {
		await renderPlan(`/plan/${WYOMING.id}`, ({ path }) =>
			path.endsWith("/corridor")
				? apiError(500, "internal_error", "Boom.")
				: undefined,
		);

		expect(
			await screen.findByText("Weather layer unavailable"),
		).toBeInTheDocument();
	});
});

describe("Going back to an earlier Plan", () => {
	it("shows its list, not the detail left open before moving on", async () => {
		const { router, user } = await renderPlan(`/plan/${WYOMING.id}`);
		await user.click(
			within(await screen.findByRole("region", { name: "Routes" })).getByRole(
				"button",
				{ name: /via I-70 W/ },
			),
		);
		expect(
			screen.getByRole("button", { name: "All routes" }),
		).toBeInTheDocument();

		await act(() =>
			router.navigate({ to: "/plan/$planId", params: { planId: FRANCINE.id } }),
		);
		await screen.findByRole("heading", {
			level: 1,
			name: "Houston, TX to New Orleans, LA",
		});
		await act(async () => router.history.back());

		await waitFor(() =>
			expect(router.state.location.pathname).toBe(`/plan/${WYOMING.id}`),
		);
		await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(3));
		expect(
			screen.queryByRole("button", { name: "All routes" }),
		).not.toBeInTheDocument();
	});
});

describe("Refresh forecast", () => {
	it("follows the refresh in one toast, then opens the new Plan", async () => {
		let answer: (response: Response) => void = () => {};
		const { router, user, calls } = await renderPlan(
			"/plan/live",
			({ method, path }) =>
				method === "POST" && path === "/api/plans/live/rerun"
					? new Promise<Response>((resolve) => {
							answer = resolve;
						})
					: undefined,
		);

		await openMenu(user);
		await user.click(
			screen.getByRole("menuitem", { name: "Refresh forecast" }),
		);

		const toastCard = await toastWith("Refreshing forecast…");
		// Still on the old Plan until the new one exists.
		expect(router.state.location.pathname).toBe("/plan/live");
		answer(Response.json({ ...LIVE, id: "fresh" }, { status: 201 }));

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/plan/fresh"),
		);
		await waitFor(() =>
			expect(toastCard).toHaveTextContent("Forecast refreshed"),
		);
		expect(screen.getAllByText("Forecast refreshed")).toHaveLength(1);
		expect(calls.some((c) => c.path === "/api/plans/fresh")).toBe(false);
	});

	it("leaves a driver who went on to edit the trip where they are, the new Plan one click away in the toast", async () => {
		let answer: (response: Response) => void = () => {};
		const { router, user } = await renderPlan(
			"/plan/live",
			({ method, path }) =>
				method === "POST" && path === "/api/plans/live/rerun"
					? new Promise<Response>((resolve) => {
							answer = resolve;
						})
					: undefined,
		);

		await openMenu(user);
		await user.click(
			screen.getByRole("menuitem", { name: "Refresh forecast" }),
		);
		const toastCard = await toastWith("Refreshing forecast…");
		await user.click(screen.getByRole("link", { name: "Edit trip" }));
		await waitFor(() => expect(router.state.location.pathname).toBe("/"));

		answer(Response.json({ ...LIVE, id: "fresh" }, { status: 201 }));
		await waitFor(() =>
			expect(toastCard).toHaveTextContent("Forecast refreshed"),
		);
		expect(router.state.location.pathname).toBe("/");

		await user.click(
			within(toastCard as HTMLElement).getByRole("button", { name: "Open" }),
		);
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/plan/fresh"),
		);
	});

	it("explains why the refresh failed in the same toast, and stays on the Plan", async () => {
		const { router, user } = await renderPlan("/plan/live", ({ method }) =>
			method === "POST"
				? apiError(422, "no_route_found", "No truck route joins these places.")
				: undefined,
		);

		await openMenu(user);
		await user.click(
			screen.getByRole("menuitem", { name: "Refresh forecast" }),
		);

		expect(await toastWith("Couldn't plan this trip")).toHaveTextContent(
			"No truck route joins these places.",
		);
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		expect(router.state.location.pathname).toBe("/plan/live");
	});
});
