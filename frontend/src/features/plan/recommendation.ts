import type { Comparison, Recommendation, Route } from "@/api/types";
import { formatDuration, formatMileCount, formatMiles } from "@/lib/format";

export type RecommendationExplanation = {
	/** One sentence: why this Route, e.g. "Recommended: no No Travel miles — I-80 W has 75 mi." */
	headline: string;
	/** What choosing it costs, when a faster Route was passed over. */
	tradeOff: string | null;
	/** Per other Route id: why it ranks below the recommended one. */
	reasons: Record<string, string>;
};

const MILE_LEVELS = {
	no_travel_miles: "No Travel",
	severe_miles: "Severe",
	high_miles: "High",
} as const;

/** "via I-80 W" → "I-80 W"; Detour labels read fine as they are. */
export function routeName(label: string): string {
	return label.startsWith("via ") ? label.slice(4) : label;
}

/**
 * Explains the Recommendation from the API's own comparisons. The headline
 * answers the driver's first question: if a faster Route was passed over, why
 * not that one; otherwise, what put this Route ahead of the runner-up.
 */
export function explainRecommendation(
	recommendation: Recommendation,
	routes: readonly Route[],
): RecommendationExplanation {
	const byId = new Map(routes.map((r) => [r.id, r]));
	const recommended = byId.get(recommendation.route_id);
	const comparisons = new Map(
		recommendation.comparisons.map((c) => [c.route_id, c]),
	);
	if (!recommended || comparisons.size === 0) {
		return {
			headline: "Recommended: the only Route found.",
			tradeOff: null,
			reasons: {},
		};
	}

	const fastest = routes.reduce((a, b) => (b.trip_s < a.trip_s ? b : a));
	const passedOver =
		fastest.trip_s < recommended.trip_s ? comparisons.get(fastest.id) : null;
	const runnerUp = comparisons.get(recommendation.ranking[1]);
	const subject = passedOver ?? runnerUp ?? [...comparisons.values()][0];
	const subjectRoute = byId.get(subject.route_id);
	const recommendedName = routeName(recommended.label);

	const reasons: Record<string, string> = {};
	for (const comparison of comparisons.values()) {
		reasons[comparison.route_id] = reason(comparison, recommendedName);
	}
	return {
		headline: `Recommended: ${headline(subject, subjectRoute, recommended)}.`,
		tradeOff:
			passedOver && subjectRoute
				? `Trip Time ${formatDuration(recommended.trip_s - fastest.trip_s)} longer than ${routeName(fastest.label)}.`
				: null,
		reasons,
	};
}

function headline(
	comparison: Comparison,
	other: Route | undefined,
	recommended: Route,
): string {
	const name = other ? routeName(other.label) : "the next Route";
	const {
		criterion,
		recommended_value: mine,
		other_value: theirs,
	} = comparison;
	if (criterion === null || mine === null || theirs === null) {
		return `ties with ${name} on every measure`;
	}
	if (criterion === "trip_time") {
		return `same risk, ${formatDuration(theirs - mine)} faster than ${name}`;
	}
	if (criterion === "average_risk") {
		const { high_mi, severe_mi, no_travel_mi } = recommended.summary;
		const among =
			high_mi + severe_mi + no_travel_mi === 0
				? "among Routes with no High, Severe or No Travel miles"
				: "at the same High, Severe and No Travel miles";
		return `lowest Average Risk ${among} — ${risk(mine)} against ${risk(theirs)} on ${name}`;
	}
	const level = MILE_LEVELS[criterion];
	return mine === 0
		? `no ${level} miles — ${name} has ${formatMiles(theirs)}`
		: `fewer ${level} miles — ${formatMiles(mine)} against ${formatMiles(theirs)} on ${name}`;
}

function reason(comparison: Comparison, recommendedName: string): string {
	const {
		criterion,
		recommended_value: mine,
		other_value: theirs,
	} = comparison;
	if (criterion === null || mine === null || theirs === null) {
		return `Ties with ${recommendedName} on every measure.`;
	}
	const lead = `Ranked below ${recommendedName}:`;
	if (criterion === "trip_time") {
		return `${lead} same risk, ${formatDuration(theirs - mine)} slower.`;
	}
	if (criterion === "average_risk") {
		return `${lead} Average Risk ${risk(theirs)} against ${risk(mine)}.`;
	}
	const level = MILE_LEVELS[criterion];
	const against = mine === 0 ? "none" : formatMiles(mine);
	return `${lead} ${formatMileCount(theirs)} ${level} miles against ${against}.`;
}

function risk(value: number): string {
	return value.toFixed(2);
}
