import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Plan } from "@/api/types";
import { FRANCINE, LIVE, renderPlan, WYOMING } from "@/test/render-plan";

vi.mock("@/components/ui/map", () => import("@/test/map-mock"));
vi.mock("@/devtools", () => ({ default: () => null }));

afterEach(() => {
	vi.unstubAllGlobals();
});

/** A Route's card in the list, or its detail card, by Route label. */
const article = (name: RegExp) => screen.getByRole("article", { name });

/**
 * A Route's detail bar, pinned over the rest of its detail: back, its name
 * (the detail's heading), its badges and Trip time.
 */
const detailBar = (name: string) => {
	const bar = screen.getByRole("heading", { level: 2, name }).parentElement;
	if (!bar) throw new Error("no detail bar");
	return within(bar);
};

/** The button that makes up a Route's card in the list. */
const cardButton = (name: RegExp) =>
	within(screen.getByRole("region", { name: "Routes" })).getByRole("button", {
		name,
	});

async function openWyoming(path = `/plan/${WYOMING.id}`) {
	const app = await renderPlan(path);
	await screen.findByRole("heading", { level: 1 });
	return app;
}

describe("Route list", () => {
	it("arrives on the list, best first, with the Recommendation selected and no detail open", async () => {
		await openWyoming();

		const routes = within(screen.getByRole("region", { name: "Routes" }));
		expect(routes.getAllByRole("article").map((a) => a.id)).toEqual([
			"route-route-2",
			"route-route-3",
			"route-route-1",
		]);
		expect(cardButton(/via I-70 W/)).toHaveAttribute("aria-current", "true");
		expect(cardButton(/via I-80 W/)).not.toHaveAttribute("aria-current");
		expect(
			screen.queryByRole("region", { name: /^Checkpoint timeline/ }),
		).not.toBeInTheDocument();
	});

	it("arrives with the Route named in the link selected, still on the list", async () => {
		await openWyoming(`/plan/${WYOMING.id}?route=route-3`);

		expect(cardButton(/via US-40 W/)).toHaveAttribute("aria-current", "true");
		expect(screen.getAllByRole("article")).toHaveLength(3);
	});

	it("sums up each card: the arrival on the Origin's clock without its zone, and what a passed-over Route loses on, marked in the colour of its Risk Level", async () => {
		await openWyoming();

		expect(article(/via I-70 W/)).toHaveTextContent(
			/Arrives Thu 5:22 PM · 525 mi/,
		);
		const noTravel = within(article(/via I-80 W/)).getByText("75 mi No Travel");
		expect(noTravel.closest("[data-loss]")).toHaveAttribute(
			"data-loss",
			"no_travel",
		);
		// Avg. risk and time aren't a Risk Level: a neutral mark.
		const risk = within(article(/via US-40 W/)).getByText("Avg. risk +0.05");
		expect(risk.closest("[data-loss]")).toHaveAttribute("data-loss", "other");
	});
});

describe("Route detail", () => {
	it("opens from a card, selecting the Route and keeping the choice in the link", async () => {
		const { router, user } = await openWyoming();

		await user.click(cardButton(/via I-80 W/));

		await waitFor(() =>
			expect(router.state.location.search).toEqual({ route: "route-1" }),
		);
		// The detail replaces the list in the column.
		expect(
			screen.queryByRole("region", { name: "Routes" }),
		).not.toBeInTheDocument();
		const detail = article(/via I-80 W/);
		expect(screen.getAllByRole("article")).toEqual([detail]);
		// Named by the heading in its bar, pinned above it.
		expect(
			screen.getByRole("heading", { level: 2, name: "via I-80 W" }),
		).toHaveFocus();
		const timeline = within(detail).getByRole("region", {
			name: "Checkpoint timeline for via I-80 W",
		});
		expect(timeline).toHaveTextContent(
			"Wind 47 mph, gusts 75 · load rule · 45°F",
		);
	});

	it("goes back to the list from All routes, keeping the selection and focusing its card", async () => {
		const { router, user } = await openWyoming();
		await user.click(cardButton(/via I-80 W/));

		await user.click(screen.getByRole("button", { name: "All routes" }));

		expect(screen.getAllByRole("article")).toHaveLength(3);
		expect(cardButton(/via I-80 W/)).toHaveFocus();
		expect(cardButton(/via I-80 W/)).toHaveAttribute("aria-current", "true");
		expect(router.state.location.search).toEqual({ route: "route-1" });
	});

	it("opens from the keyboard and goes back on Escape", async () => {
		const { user } = await openWyoming();
		cardButton(/via US-40 W/).focus();

		await user.keyboard("{Enter}");
		expect(
			screen.getByRole("region", {
				name: "Checkpoint timeline for via US-40 W",
			}),
		).toBeInTheDocument();

		await user.keyboard("{Escape}");
		expect(screen.getAllByRole("article")).toHaveLength(3);
		expect(cardButton(/via US-40 W/)).toHaveFocus();
	});

	it("closes a pinned Checkpoint's popup on Escape before leaving the detail", async () => {
		const { user } = await openWyoming();
		await user.click(cardButton(/via I-70 W/));
		const row = screen.getByRole("button", { name: /^Mile 25, Moderate,/ });
		await user.click(row);
		expect(screen.getByTestId("map-popup")).toBeInTheDocument();

		await user.keyboard("{Escape}");
		expect(screen.queryByTestId("map-popup")).not.toBeInTheDocument();
		expect(article(/via I-70 W/)).toBeInTheDocument();
		expect(screen.getAllByRole("article")).toHaveLength(1);

		await user.keyboard("{Escape}");
		expect(screen.getAllByRole("article")).toHaveLength(3);
	});

	it("opens from the Route's label on the map", async () => {
		const { router, user } = await openWyoming();

		await user.click(
			screen.getByRole("button", { name: "via I-80 W: select this Route" }),
		);

		await waitFor(() =>
			expect(router.state.location.search).toEqual({ route: "route-1" }),
		);
		expect(
			screen.getByRole("region", {
				name: "Checkpoint timeline for via I-80 W",
			}),
		).toBeInTheDocument();
	});

	it("labels each Route on the map with its name and Trip time, the selected one pressed", async () => {
		await openWyoming();

		const label = (name: string) =>
			screen.getByRole("button", { name: `${name}: select this Route` });
		expect(label("via I-70 W, recommended")).toHaveTextContent(
			"I-70 W · 9 h 22 min",
		);
		expect(label("via I-70 W, recommended")).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		expect(label("via I-70 W, recommended")).toHaveAttribute(
			"data-variant",
			"sign",
		);
		expect(label("via I-80 W")).toHaveTextContent("I-80 W · 8 h 42 min");
		expect(label("via I-80 W")).toHaveAttribute("data-variant", "plain");
		expect(label("via I-80 W")).toHaveAttribute("aria-pressed", "false");
		expect(label("via US-40 W")).toHaveTextContent("US-40 W · 10 h 11 min");
	});

	it("shortens the labels on a phone's narrow map", async () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn((query: string) => ({
				matches: query === "(max-width: 767px)",
				addEventListener: () => {},
				removeEventListener: () => {},
			})),
		);
		await openWyoming();

		expect(
			screen.getByRole("button", {
				name: "via I-70 W, recommended: select this Route",
			}),
		).toHaveTextContent("I-70 W · 9h 22m");
		expect(
			screen.getByRole("button", { name: "via US-40 W: select this Route" }),
		).toHaveTextContent("US-40 W · 10h 11m");
	});

	it("fades the selected Route's own label while one of its cards is pinned, so it never covers the card", async () => {
		const { user } = await openWyoming();
		await user.click(cardButton(/via I-70 W/));
		const label = (name: string) =>
			screen.getByRole("button", { name: `${name}: select this Route` });
		const row = screen.getByRole("button", { name: /^Mile 25, Moderate,/ });

		await user.click(row);
		expect(label("via I-70 W, recommended")).toHaveAttribute("inert");
		expect(label("via I-70 W, recommended")).toHaveClass("opacity-0");
		expect(label("via I-80 W")).not.toHaveAttribute("inert");

		await user.click(row);
		expect(label("via I-70 W, recommended")).not.toHaveAttribute("inert");
		expect(label("via I-70 W, recommended")).not.toHaveClass("opacity-0");
	});

	/** The part of the panel that scrolls from tablets up, under its header. */
	const scrollingBody = () => {
		const scrollers = screen
			.getByRole("region", { name: "Plan" })
			.querySelectorAll<HTMLElement>("[data-panel-scroll]");
		const body = scrollers.item(scrollers.length - 1);
		if (!body) throw new Error("no scrolling column");
		return body;
	};

	it("opens at the top of the column", async () => {
		const { user } = await openWyoming();
		const column = scrollingBody();
		column.scrollTop = 240;

		await user.click(cardButton(/via US-40 W/));

		expect(column.scrollTop).toBe(0);
	});

	it("keeps the trip summary and its back row in place while the rest scrolls under them", async () => {
		const { user } = await openWyoming();
		await user.click(cardButton(/via I-80 W/));
		const body = scrollingBody();

		const heading = screen.getByRole("heading", {
			level: 2,
			name: "via I-80 W",
		});
		expect(body.contains(heading)).toBe(false);
		expect(
			body.contains(screen.getByRole("button", { name: "All routes" })),
		).toBe(false);
		expect(body.contains(screen.getByRole("heading", { level: 1 }))).toBe(
			false,
		);
		expect(
			body.contains(
				screen.getByRole("region", {
					name: "Checkpoint timeline for via I-80 W",
				}),
			),
		).toBe(true);
	});

	it("leads with the Trip time in its header and sums up the rest in a grid, each hard word explained in a tooltip", async () => {
		const { user } = await openWyoming();
		await user.click(cardButton(/via I-70 W/));

		const stats = within(article(/via I-70 W/));
		const trip = detailBar("via I-70 W").getByRole("button", {
			name: "Trip time 9 h 22 min",
		});
		expect(trip).toHaveAccessibleDescription(
			"Drive time plus breaks and rests",
		);

		const fact = (term: string) =>
			stats.getByText(term, { selector: "dt, dt *" }).closest("div");
		expect(stats.getAllByRole("term").map((term) => term.textContent)).toEqual([
			"Drive time",
			"Distance",
			"Arrives",
			"Rest stops",
			"Avg. risk",
		]);
		expect(fact("Drive time")).toHaveTextContent(/^Drive time8 h 52 min$/);
		expect(fact("Distance")).toHaveTextContent(/^Distance525 mi$/);
		// Salt Lake City keeps Denver's clock: the zone goes without saying.
		expect(fact("Arrives")).toHaveTextContent(/^ArrivesThu 5:22 PM$/);
		expect(fact("Rest stops")).toHaveTextContent(/^Rest stops1$/);
		expect(fact("Avg. risk")).toHaveTextContent(/^Avg\. risk0\.10$/);

		const avg = stats.getByRole("button", { name: "Avg. risk" });
		expect(avg).toHaveAccessibleDescription(
			"Coverage-weighted, Low 0 to No Travel 4",
		);
		await user.hover(avg);
		await waitFor(() =>
			expect(
				document.querySelector("[data-slot=tooltip-content]"),
			).toHaveTextContent("Coverage-weighted, Low 0 to No Travel 4"),
		);
	});

	it("names the arrival's zone where it isn't the Origin's", async () => {
		const chicago: Plan = {
			...LIVE,
			id: "chicago",
			trip: { ...LIVE.trip, origin_time_zone: "America/Chicago" },
		};
		const { user } = await renderPlan("/plan/chicago", ({ path }) =>
			path === "/api/plans/chicago" ? Response.json(chicago) : undefined,
		);
		await screen.findByRole("heading", { level: 1 });
		expect(article(/via I-70 W/)).toHaveTextContent(
			/Arrives Thu 5:22 PM MDT · /,
		);
		await user.click(cardButton(/via I-70 W/));

		expect(
			within(article(/via I-70 W/))
				.getByText("Arrives")
				.closest("div"),
		).toHaveTextContent(/^ArrivesThu 5:22 PM MDT$/);
	});

	it("marks the Recommendation and says why it won", async () => {
		const { user } = await openWyoming();
		await user.click(cardButton(/via I-70 W/));

		const detail = article(/via I-70 W/);
		expect(
			detailBar("via I-70 W").getByText("Recommended"),
		).toBeInTheDocument();
		expect(detail).toHaveTextContent(
			"Avoids 75 mi of No Travel on I\u201180 W · +40 min",
		);
	});

	it("gives another Route's Risk Miles by level and why it ranks lower", async () => {
		const { user } = await openWyoming();
		await user.click(cardButton(/via I-80 W/));

		const detail = article(/via I-80 W/);
		expect(
			detailBar("via I-80 W").queryByText("Recommended"),
		).not.toBeInTheDocument();
		const legend = within(
			within(detail).getByRole("list", { name: "Risk miles" }),
		);
		expect(legend.getByText("No Travel").parentElement).toHaveTextContent(
			"No Travel 75 mi",
		);
		expect(legend.getByText("Severe").parentElement).toHaveTextContent(
			"Severe 100 mi",
		);
		expect(detail).toHaveTextContent(
			"Ranked below I\u201170 W: 75 mi No Travel, against none",
		);
	});

	it("pins a Checkpoint from the timeline and shows its facts over the map", async () => {
		const { user } = await openWyoming();
		await user.click(cardButton(/via I-70 W/));
		const row = screen.getByRole("button", { name: /^Mile 25, Moderate,/ });

		await user.hover(row);
		// Hovering a row only highlights it on the map.
		expect(screen.queryByTestId("map-popup")).not.toBeInTheDocument();

		await user.click(row);
		expect(row).toHaveAttribute("aria-pressed", "true");
		const popup = screen.getByTestId("map-popup");
		expect(popup).toHaveTextContent("ETA 8:39 AM MDT");
		expect(popup).toHaveTextContent("Gust 75 mph");

		await user.click(row);
		expect(row).toHaveAttribute("aria-pressed", "false");
		expect(screen.queryByTestId("map-popup")).not.toBeInTheDocument();
	});

	it("sums up a Checkpoint in two short lines beside its clock time, the zone named on its day's heading", async () => {
		const { user } = await openWyoming();
		await user.click(cardButton(/via I-70 W/));

		const row = screen.getByRole("button", { name: /^Mile 25, Moderate,/ });
		// The name keeps the zone the screen leaves to the day heading.
		expect(row).toHaveAccessibleName(
			"Mile 25, Moderate, Wind 34 mph, 8:39 AM MDT",
		);
		expect(row).toHaveAccessibleDescription("Wind 34 mph, gusts 75 · 42°F");
		expect(row.closest("li")).toHaveTextContent(
			/^8:39 AMMile 25ModerateWind 34 mph, gusts 75 · 42°F$/,
		);

		const timeline = screen.getByRole("list", {
			name: "Checkpoints on via I-70 W",
		});
		expect(within(timeline).getAllByRole("listitem")[0]).toHaveTextContent(
			/^Thu 12 Mar · MDT$/,
		);
		// No rain or snow fell on this Route: none is listed as 0.00 in/hr.
		expect(timeline).not.toHaveTextContent("in/hr");
	});

	it("lists the Route's Checkpoints, Rest Stops and days", async () => {
		const { user } = await openWyoming();
		await user.click(cardButton(/via I-70 W/));

		const timeline = within(
			screen.getByRole("list", { name: "Checkpoints on via I-70 W" }),
		);
		// 22 Checkpoints, one 30-minute break, one day heading.
		expect(timeline.getAllByRole("listitem")).toHaveLength(24);
		expect(timeline.getByText("30-minute break")).toBeInTheDocument();
		expect(timeline.getByText("Thu 12 Mar")).toBeInTheDocument();
		expect(timeline.getByText("MDT")).toBeInTheDocument();
	});

	it("marks a Detour Route and says when it has no Rest Stops", async () => {
		const { user } = await renderPlan(`/plan/${FRANCINE.id}`);
		await screen.findByRole("heading", { level: 1 });
		await user.click(cardButton(/Detour via Lecompte, LA/));

		const detail = article(/Detour via Lecompte, LA/);
		expect(
			detailBar("Detour via Lecompte, LA").getByText("Detour"),
		).toBeInTheDocument();
		expect(
			within(detail).getByText("Rest stops").closest("div"),
		).toHaveTextContent(/^Rest stopsNone$/);
	});

	it("says a Route's Avg. risk is unknown when none of it has a forecast", async () => {
		const blind: Plan = {
			...LIVE,
			id: "blind",
			routes: LIVE.routes.map((r) =>
				r.id === "route-3"
					? { ...r, summary: { ...r.summary, average_risk: null } }
					: r,
			),
		};
		const { user } = await renderPlan("/plan/blind", ({ path }) =>
			path === "/api/plans/blind" ? Response.json(blind) : undefined,
		);
		await screen.findByRole("heading", { level: 1 });
		await user.click(cardButton(/via US-40 W/));

		expect(
			within(article(/via US-40 W/))
				.getByText("Avg. risk")
				.closest("div"),
		).toHaveTextContent(/^Avg\. riskUnknown$/);
	});
});

describe("No Safe Route", () => {
	const unsafe: Plan = { ...LIVE, id: "unsafe", no_safe_route: true };
	const openUnsafe = async () => {
		const app = await renderPlan("/plan/unsafe", ({ path }) =>
			path === "/api/plans/unsafe" ? Response.json(unsafe) : undefined,
		);
		await screen.findByRole("heading", { level: 1 });
		return app;
	};

	it("marks the Route with the least No Travel in grey, on its card and its detail", async () => {
		const { user } = await openUnsafe();

		const card = article(/via I-70 W/);
		expect(card).toHaveTextContent("Least No Travel");
		expect(card).not.toHaveTextContent("Recommended");

		await user.click(cardButton(/via I-70 W/));
		expect(
			detailBar("via I-70 W").getByText("Least No Travel"),
		).toBeInTheDocument();
	});

	it("labels that Route on the map like any selected Route, never as the green sign", async () => {
		await openUnsafe();

		const label = screen.getByRole("button", {
			name: "via I-70 W, least No Travel: select this Route",
		});
		expect(label).toHaveAttribute("data-variant", "selected");
		expect(label).toHaveTextContent("I-70 W · 9 h 22 min");
	});
});
