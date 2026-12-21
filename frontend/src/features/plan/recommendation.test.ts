import { describe, expect, it } from "vitest";
import type { Comparison, Plan, Route, RouteSummary } from "@/api/types";
import francine from "@/test/fixtures/hurricane-francine-rain.plan.json";
import wyoming from "@/test/fixtures/wyoming-high-wind.plan.json";
import { explainRecommendation, routeName } from "./recommendation";

const NO_MILES: RouteSummary = {
	low_mi: 100,
	moderate_mi: 0,
	high_mi: 0,
	severe_mi: 0,
	no_travel_mi: 0,
	unknown_mi: 0,
	average_risk: 0,
};

function route(
	id: string,
	label: string,
	trip_s: number,
	summary: Partial<RouteSummary> = {},
): Route {
	return {
		id,
		label,
		trip_s,
		summary: { ...NO_MILES, ...summary },
	} as Route;
}

function explain(
	routes: Route[],
	deciding: Comparison["criterion"],
	comparisons: Omit<Comparison, "route_id">[],
) {
	const [recommended, ...others] = routes;
	return explainRecommendation(
		{
			route_id: recommended.id,
			deciding_criterion: deciding,
			ranking: routes.map((r) => r.id),
			comparisons: comparisons.map((c, i) => ({
				...c,
				route_id: others[i].id,
			})),
		},
		routes,
	);
}

describe("explainRecommendation on the recorded Scenarios", () => {
	it("Wyoming: answers why not the faster I-80, and what that costs", () => {
		const plan = wyoming as unknown as Plan;
		const why = explainRecommendation(plan.recommendation, plan.routes);

		// Route names keep together with a non-breaking hyphen.
		expect(why.headline).toBe(
			"Avoids 75 mi of No Travel on I\u201180 W · +40 min",
		);
		expect(why.reasons).toEqual({
			"route-1": "Ranked below I\u201170 W: 75 mi No Travel, against none",
			"route-3": "Ranked below I\u201170 W: avg. risk 0.15, against 0.10",
		});
		expect(why.chips).toEqual({
			"route-1": { label: "75 mi No Travel", level: "no_travel" },
			"route-3": { label: "Avg. risk +0.05", level: null },
		});
	});

	it("Francine: the fastest Route is also the safest, so it is compared with the runner-up", () => {
		const plan = francine as unknown as Plan;
		const why = explainRecommendation(plan.recommendation, plan.routes);

		expect(why.headline).toBe(
			"Avoids No Travel — Detour via Lecompte, LA has 47.9 mi",
		);
		expect(why.reasons["route-2"]).toBe(
			"Ranked below I\u201110 E: 50 mi No Travel, against none",
		);
		expect(why.chips).toEqual({
			"route-2": { label: "50 mi No Travel", level: "no_travel" },
			"route-3": { label: "47.9 mi No Travel", level: "no_travel" },
		});
	});
});

describe("explainRecommendation when the fastest Route is passed over", () => {
	// The runner-up is US-40 W, but the driver's question is "why not I-80?".
	const passedOver = (comparison: Omit<Comparison, "route_id">) =>
		explainRecommendation(
			{
				route_id: "a",
				deciding_criterion: "average_risk",
				ranking: ["a", "b", "c"],
				comparisons: [
					{
						route_id: "b",
						criterion: "average_risk",
						recommended_value: 0.1,
						other_value: 0.15,
					},
					{ route_id: "c", ...comparison },
				],
			},
			[
				route("a", "via I-70 W", 32_400, { average_risk: 0.1 }),
				route("b", "via US-40 W", 36_000),
				route("c", "via I-80 W", 28_800),
			],
		);

	it("compares with the fastest Route, not the runner-up, and says what it costs", () => {
		const why = passedOver({
			criterion: "severe_miles",
			recommended_value: 0,
			other_value: 125,
		});
		expect(why.headline).toBe("Avoids 125 mi of Severe on I\u201180 W · +1 h");
		expect(why.reasons).toEqual({
			b: "Ranked below I\u201170 W: avg. risk 0.15, against 0.10",
			c: "Ranked below I\u201170 W: 125 mi Severe, against none",
		});
		expect(why.chips).toEqual({
			b: { label: "Avg. risk +0.05", level: null },
			c: { label: "125 mi Severe", level: "severe" },
		});
	});

	it("when both have miles at the deciding level", () => {
		const why = passedOver({
			criterion: "high_miles",
			recommended_value: 25,
			other_value: 50,
		});
		expect(why.headline).toBe(
			"Fewer High miles than I\u201180 W (25 vs 50 mi) · +1 h",
		);
		expect(why.chips.c).toEqual({ label: "50 mi High", level: "high" });
	});

	it("when Average Risk decides", () => {
		const why = passedOver({
			criterion: "average_risk",
			recommended_value: 0.1,
			other_value: 0.45,
		});
		expect(why.headline).toBe(
			"Lower avg. risk than I\u201180 W (0.10 vs 0.45) · +1 h",
		);
		expect(why.chips.c).toEqual({ label: "Avg. risk +0.35", level: null });
	});
});

describe("explainRecommendation by deciding criterion", () => {
	it("No Travel miles, when every Route has some (No Safe Route)", () => {
		const why = explain(
			[route("a", "via I-80 W", 100), route("b", "via I-70 W", 200)],
			"no_travel_miles",
			[
				{
					criterion: "no_travel_miles",
					recommended_value: 12.5,
					other_value: 40,
				},
			],
		);
		expect(why.headline).toBe(
			"Fewer No Travel miles — 12.5 vs 40 mi on I\u201170 W",
		);
		expect(why.reasons.b).toBe(
			"Ranked below I\u201180 W: 40 mi No Travel, against 12.5 mi",
		);
		expect(why.chips.b).toEqual({
			label: "40 mi No Travel",
			level: "no_travel",
		});
	});

	it("Severe miles", () => {
		const why = explain(
			[route("a", "via I-80 W", 100), route("b", "via I-70 W", 200)],
			"severe_miles",
			[{ criterion: "severe_miles", recommended_value: 0, other_value: 125 }],
		);
		expect(why.headline).toBe("Avoids Severe — I\u201170 W has 125 mi");
		expect(why.reasons.b).toBe(
			"Ranked below I\u201180 W: 125 mi Severe, against none",
		);
		expect(why.chips.b).toEqual({ label: "125 mi Severe", level: "severe" });
	});

	it("High miles, some on each Route", () => {
		const why = explain(
			[route("a", "via I-80 W", 100), route("b", "via I-70 W", 200)],
			"high_miles",
			[{ criterion: "high_miles", recommended_value: 25, other_value: 50 }],
		);
		expect(why.headline).toBe("Fewer High miles — 25 vs 50 mi on I\u201170 W");
		expect(why.reasons.b).toBe(
			"Ranked below I\u201180 W: 50 mi High, against 25 mi",
		);
		expect(why.chips.b).toEqual({ label: "50 mi High", level: "high" });
	});

	it("High miles that differ only in the tenths the ranking compares", () => {
		const why = explain(
			[route("a", "via I-80 W", 100), route("b", "via I-70 W", 200)],
			"high_miles",
			[
				{
					criterion: "high_miles",
					recommended_value: 100.1,
					other_value: 100.2,
				},
			],
		);
		expect(why.headline).toBe(
			"Fewer High miles — 100.1 vs 100.2 mi on I\u201170 W",
		);
		expect(why.reasons.b).toBe(
			"Ranked below I\u201180 W: 100.2 mi High, against 100.1 mi",
		);
		expect(why.chips.b).toEqual({ label: "100.2 mi High", level: "high" });
	});

	it("No Travel miles below a tenth of a mile", () => {
		const why = explain(
			[route("a", "via I-80 W", 100), route("b", "via I-70 W", 200)],
			"no_travel_miles",
			[
				{
					criterion: "no_travel_miles",
					recommended_value: 0,
					other_value: 0.04,
				},
			],
		);
		expect(why.headline).toBe("Avoids No Travel — I\u201170 W has <0.1 mi");
		expect(why.chips.b).toEqual({
			label: "<0.1 mi No Travel",
			level: "no_travel",
		});
	});

	it("Average Risk among Routes with no High, Severe or No Travel miles", () => {
		const why = explain(
			[
				route("a", "via I-70 W", 100, { average_risk: 0.1 }),
				route("b", "via US-40 W", 200),
			],
			"average_risk",
			[
				{
					criterion: "average_risk",
					recommended_value: 0.1,
					other_value: 0.15,
				},
			],
		);
		expect(why.headline).toBe(
			"Lowest avg. risk, with no High or worse miles — 0.10 vs 0.15 on US\u201140 W",
		);
	});

	it("Average Risk at equal, non-zero risk miles", () => {
		const why = explain(
			[
				route("a", "via I-70 W", 100, { severe_mi: 25, average_risk: 1.2 }),
				route("b", "via US-40 W", 200, { severe_mi: 25 }),
			],
			"average_risk",
			[
				{
					criterion: "average_risk",
					recommended_value: 1.2,
					other_value: 1.35,
				},
			],
		);
		expect(why.headline).toBe(
			"Lowest avg. risk at the same High or worse miles — 1.20 vs 1.35 on US\u201140 W",
		);
		expect(why.reasons.b).toBe(
			"Ranked below I\u201170 W: avg. risk 1.35, against 1.20",
		);
		expect(why.chips.b).toEqual({ label: "Avg. risk +0.15", level: null });
	});

	it("Trip Time, when the risk is the same", () => {
		const why = explain(
			[route("a", "via I-70 W", 29_508), route("b", "via I-80 W", 32_028)],
			"trip_time",
			[
				{
					criterion: "trip_time",
					recommended_value: 29_508,
					other_value: 32_028,
				},
			],
		);
		expect(why.headline).toBe("Same risk, 42 min faster than I\u201180 W");
		expect(why.reasons.b).toBe(
			"Ranked below I\u201170 W: same risk, 42 min slower",
		);
		expect(why.chips.b).toEqual({ label: "42 min slower", level: null });
	});

	it("Trip Time, when neither Route has a usable forecast", () => {
		const unknown = { low_mi: 0, unknown_mi: 100, average_risk: null };
		const why = explain(
			[
				route("a", "via I-70 W", 29_508, unknown),
				route("b", "via I-80 W", 32_028, unknown),
			],
			"trip_time",
			[
				{
					criterion: "trip_time",
					recommended_value: 29_508,
					other_value: 32_028,
				},
			],
		);
		expect(why.headline).toBe("Shortest trip time — risk couldn't be compared");
		expect(why.reasons.b).toBe(
			"Ranked below I\u201170 W: 42 min slower — risk couldn't be compared",
		);
		expect(why.chips.b).toEqual({ label: "42 min slower", level: null });
	});

	it("Average Risk, when the other Route has no usable forecast", () => {
		const why = explain(
			[
				route("a", "via I-70 W", 3_600),
				route("b", "via I-80 W", 3_540, {
					average_risk: null,
					unknown_mi: 100,
				}),
			],
			"average_risk",
			[{ criterion: "average_risk", recommended_value: 0, other_value: null }],
		);
		// I-80 W is faster, so the headline answers why not I-80 W.
		expect(why.headline).toBe(
			"Usable forecast, avg. risk 0.00 — I\u201180 W has none · +1 min",
		);
		expect(why.reasons.b).toBe(
			"Ranked below I\u201170 W: no usable forecast, so its avg. risk is unknown",
		);
		expect(why.chips.b).toEqual({ label: "No usable forecast", level: null });
	});

	it("Average Risk against a runner-up with no usable forecast", () => {
		const why = explain(
			[
				route("a", "via I-70 W", 100, { average_risk: 0.25 }),
				route("b", "via I-80 W", 200, { average_risk: null }),
			],
			"average_risk",
			[
				{
					criterion: "average_risk",
					recommended_value: 0.25,
					other_value: null,
				},
			],
		);
		expect(why.headline).toBe(
			"Avg. risk 0.25 — I\u201180 W has no usable forecast",
		);
		expect(why.chips.b).toEqual({ label: "No usable forecast", level: null });
	});

	it("Trip Time, won by a second", () => {
		const why = explain(
			[route("a", "via I-70 W", 29_508), route("b", "via I-80 W", 29_509)],
			"trip_time",
			[
				{
					criterion: "trip_time",
					recommended_value: 29_508,
					other_value: 29_509,
				},
			],
		);
		expect(why.headline).toBe("Same risk, 1 s faster than I\u201180 W");
		expect(why.reasons.b).toBe(
			"Ranked below I\u201170 W: same risk, 1 s slower",
		);
		expect(why.chips.b).toEqual({ label: "1 s slower", level: null });
	});

	it("Average Risk that differs below the hundredths shown", () => {
		const why = explain(
			[
				route("a", "via I-70 W", 100, { average_risk: 0.101 }),
				route("b", "via US-40 W", 200, { average_risk: 0.104 }),
			],
			"average_risk",
			[
				{
					criterion: "average_risk",
					recommended_value: 0.101,
					other_value: 0.104,
				},
			],
		);
		expect(why.chips.b).toEqual({ label: "Avg. risk +<0.01", level: null });
	});

	it("a tie on every criterion", () => {
		const why = explain(
			[route("a", "via I-70 W", 100), route("b", "via I-80 W", 100)],
			null,
			[{ criterion: null, recommended_value: null, other_value: null }],
		);
		expect(why.headline).toBe("Ties with I\u201180 W on every measure");
		expect(why.reasons.b).toBe("Ties with I\u201170 W on every measure");
		expect(why.chips.b).toEqual({
			label: "Ties on every measure",
			level: null,
		});
	});

	it("a single Route", () => {
		const why = explain([route("a", "via I-70 W", 100)], null, []);
		expect(why.headline).toBe("Only route found");
		expect(why.reasons).toEqual({});
		expect(why.chips).toEqual({});
	});
});

describe("routeName", () => {
	it("drops the leading 'via' that reads oddly mid-sentence", () => {
		expect(routeName("via I-80 W")).toBe("I-80 W");
		expect(routeName("Detour via Lecompte, LA")).toBe(
			"Detour via Lecompte, LA",
		);
	});
});
