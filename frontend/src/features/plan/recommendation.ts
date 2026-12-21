import type { Comparison, Recommendation, Route } from "@/api/types";
import {
	formatDurationDifference,
	formatMileCount,
	formatMileCountPair,
	formatMiles,
} from "@/lib/format";

export type RecommendationExplanation = {
	/**
	 * One sentence: why this Route. Against the fastest Route when that one was
	 * passed over ("Recommended: I-70 W avoids 75 No Travel miles on I-80 W,
	 * for 40 min more Trip Time."), else against the runner-up.
	 */
	headline: string;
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
 * answers the driver's first question: if the fastest Route was passed over,
 * why not that one and at what cost; otherwise, what put this Route ahead of
 * the runner-up.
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
		return { headline: "Recommended: the only Route found.", reasons: {} };
	}

	const fastest = routes.reduce((a, b) => (b.trip_s < a.trip_s ? b : a));
	const passedOver =
		fastest.trip_s < recommended.trip_s ? comparisons.get(fastest.id) : null;
	const reasons: Record<string, string> = {};
	for (const comparison of comparisons.values()) {
		reasons[comparison.route_id] = reason(
			comparison,
			recommended,
			byId.get(comparison.route_id),
		);
	}
	const versusFastest =
		passedOver && againstFastest(passedOver, recommended, fastest);
	if (versusFastest) {
		return { headline: `Recommended: ${versusFastest}.`, reasons };
	}
	const subject =
		comparisons.get(recommendation.ranking[1]) ?? [...comparisons.values()][0];
	return {
		headline: `Recommended: ${headline(subject, byId.get(subject.route_id), recommended)}.`,
		reasons,
	};
}

/** "I-70 W avoids 75 No Travel miles on I-80 W, for 40 min more Trip Time". */
function againstFastest(
	comparison: Comparison,
	recommended: Route,
	fastest: Route,
): string | null {
	const {
		criterion,
		recommended_value: mine,
		other_value: theirs,
	} = comparison;
	if (criterion === null || criterion === "trip_time" || mine === null) {
		return null;
	}
	const name = routeName(recommended.label);
	const other = routeName(fastest.label);
	const cost = `for ${formatDurationDifference(recommended.trip_s - fastest.trip_s)} more Trip Time`;
	if (theirs === null) {
		// Only Average Risk can be missing: every Checkpoint of it is Unknown.
		return `${name} has a usable forecast (Average Risk ${risk(mine)}) and ${other} has none, ${cost}`;
	}
	if (criterion === "average_risk") {
		return `${name} has a lower Average Risk than ${other} (${risk(mine)} against ${risk(theirs)}), ${cost}`;
	}
	const level = MILE_LEVELS[criterion];
	const [few, more] = formatMileCountPair(mine, theirs);
	return mine === 0
		? `${name} avoids ${formatMileCount(theirs)} ${level} miles on ${other}, ${cost}`
		: `${name} has fewer ${level} miles than ${other} (${few} mi against ${more} mi), ${cost}`;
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
	if (criterion === null || mine === null) {
		return `ties with ${name} on every measure`;
	}
	if (theirs === null) {
		return `Average Risk ${risk(mine)} — ${name} has no usable forecast`;
	}
	if (criterion === "trip_time") {
		return noRiskToCompare(recommended, other)
			? `shortest Trip Time — ${NOT_COMPARED}`
			: `same risk, ${formatDurationDifference(theirs - mine)} faster than ${name}`;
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
	const [few, more] = formatMileCountPair(mine, theirs);
	return mine === 0
		? `no ${level} miles — ${name} has ${formatMiles(theirs)}`
		: `fewer ${level} miles — ${few} mi against ${more} mi on ${name}`;
}

function reason(
	comparison: Comparison,
	recommended: Route,
	other: Route | undefined,
): string {
	const recommendedName = routeName(recommended.label);
	const otherName = other ? routeName(other.label) : "this Route";
	const {
		criterion,
		recommended_value: mine,
		other_value: theirs,
	} = comparison;
	if (criterion === null || mine === null) {
		return `Ties with ${recommendedName} on every measure.`;
	}
	const lead = `Ranked below ${recommendedName}:`;
	if (theirs === null) {
		return `${lead} ${otherName} has no usable forecast, so its Average Risk is unknown.`;
	}
	if (criterion === "trip_time") {
		const slower = `${formatDurationDifference(theirs - mine)} slower`;
		return noRiskToCompare(recommended, other)
			? `${lead} ${slower} — ${NOT_COMPARED}.`
			: `${lead} same risk, ${slower}.`;
	}
	if (criterion === "average_risk") {
		return `${lead} Average Risk ${risk(theirs)} against ${risk(mine)}.`;
	}
	const level = MILE_LEVELS[criterion];
	const [few, more] = formatMileCountPair(mine, theirs);
	return `${lead} ${more} ${level} miles against ${mine === 0 ? "none" : `${few} mi`}.`;
}

const NOT_COMPARED = "weather risk could not be compared";

/** Neither Route has a usable forecast, so equal risk only means unknown risk. */
function noRiskToCompare(recommended: Route, other: Route | undefined) {
	return (
		recommended.summary.average_risk === null &&
		other?.summary.average_risk === null
	);
}

function risk(value: number): string {
	return value.toFixed(2);
}
