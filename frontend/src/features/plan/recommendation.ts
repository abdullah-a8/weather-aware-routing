import type { Comparison, Recommendation, Route } from "@/api/types";
import {
	formatDurationDifference,
	formatMileCountPair,
	formatMiles,
} from "@/lib/format";
import type { RiskLevel } from "@/lib/risk";

export type RecommendationExplanation = {
	/**
	 * One short line: why this Route. Against the fastest Route when that one
	 * was passed over, with what it costs ("Avoids 75 mi of No Travel on
	 * I‑80 W · +40 min"), else against the runner-up.
	 */
	headline: string;
	/** Per other Route id: why it ranks below the recommended one, in a sentence. */
	reasons: Record<string, string>;
	/** Per other Route id: the one fact it loses on, chip-short. */
	chips: Record<string, LossChip>;
};

/**
 * The one fact a Route loses on ("75 mi No Travel"), and the Risk Level it
 * counts miles of, if any (null for Average Risk, Trip Time or a tie).
 */
export type LossChip = { label: string; level: RiskLevel | null };

const MILE_LEVELS = {
	no_travel_miles: "No Travel",
	severe_miles: "Severe",
	high_miles: "High",
} as const;

const MILE_RISK: Record<keyof typeof MILE_LEVELS, RiskLevel> = {
	no_travel_miles: "no_travel",
	severe_miles: "severe",
	high_miles: "high",
};

/** "via I-80 W" → "I-80 W"; Detour labels read fine as they are. */
export function routeName(label: string): string {
	return label.startsWith("via ") ? label.slice(4) : label;
}

/**
 * A Route's name inside a line of text: "I‑70 W" never breaks after its
 * hyphen, as a non-breaking hyphen takes its place.
 */
function nameInText(label: string): string {
	return routeName(label).replace(/\b([A-Z]{1,2})-(\d)/g, "$1\u2011$2");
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
		return { headline: "Only route found", reasons: {}, chips: {} };
	}

	const fastest = routes.reduce((a, b) => (b.trip_s < a.trip_s ? b : a));
	const passedOver =
		fastest.trip_s < recommended.trip_s ? comparisons.get(fastest.id) : null;
	const reasons: Record<string, string> = {};
	const chips: Record<string, LossChip> = {};
	for (const comparison of comparisons.values()) {
		reasons[comparison.route_id] = reason(
			comparison,
			recommended,
			byId.get(comparison.route_id),
		);
		chips[comparison.route_id] = lossChip(comparison);
	}
	const versusFastest =
		passedOver && againstFastest(passedOver, recommended, fastest);
	if (versusFastest) return { headline: versusFastest, reasons, chips };
	const subject =
		comparisons.get(recommendation.ranking[1]) ?? [...comparisons.values()][0];
	return {
		headline: headline(subject, byId.get(subject.route_id), recommended),
		reasons,
		chips,
	};
}

/** "Avoids 75 mi of No Travel on I‑80 W · +40 min". */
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
	const other = nameInText(fastest.label);
	const cost = `· +${formatDurationDifference(recommended.trip_s - fastest.trip_s)}`;
	if (theirs === null) {
		// Only Average Risk can be missing: every Checkpoint of it is Unknown.
		return `Usable forecast, avg. risk ${risk(mine)} — ${other} has none ${cost}`;
	}
	if (criterion === "average_risk") {
		return `Lower avg. risk than ${other} (${risk(mine)} vs ${risk(theirs)}) ${cost}`;
	}
	const level = MILE_LEVELS[criterion];
	const [few, more] = formatMileCountPair(mine, theirs);
	return mine === 0
		? `Avoids ${formatMiles(theirs)} of ${level} on ${other} ${cost}`
		: `Fewer ${level} miles than ${other} (${few} vs ${more} mi) ${cost}`;
}

function headline(
	comparison: Comparison,
	other: Route | undefined,
	recommended: Route,
): string {
	const name = other ? nameInText(other.label) : "the next route";
	const {
		criterion,
		recommended_value: mine,
		other_value: theirs,
	} = comparison;
	if (criterion === null || mine === null) {
		return `Ties with ${name} on every measure`;
	}
	if (theirs === null) {
		return `Avg. risk ${risk(mine)} — ${name} has no usable forecast`;
	}
	if (criterion === "trip_time") {
		return noRiskToCompare(recommended, other)
			? `Shortest trip time — ${NOT_COMPARED}`
			: `Same risk, ${formatDurationDifference(theirs - mine)} faster than ${name}`;
	}
	if (criterion === "average_risk") {
		const { high_mi, severe_mi, no_travel_mi } = recommended.summary;
		const among =
			high_mi + severe_mi + no_travel_mi === 0
				? ", with no High or worse miles"
				: " at the same High or worse miles";
		return `Lowest avg. risk${among} — ${risk(mine)} vs ${risk(theirs)} on ${name}`;
	}
	const level = MILE_LEVELS[criterion];
	const [few, more] = formatMileCountPair(mine, theirs);
	return mine === 0
		? `Avoids ${level} — ${name} has ${formatMiles(theirs)}`
		: `Fewer ${level} miles — ${few} vs ${more} mi on ${name}`;
}

/** "Ranked below I‑70 W: 75 mi No Travel, against none". */
function reason(
	comparison: Comparison,
	recommended: Route,
	other: Route | undefined,
): string {
	const recommendedName = nameInText(recommended.label);
	const {
		criterion,
		recommended_value: mine,
		other_value: theirs,
	} = comparison;
	if (criterion === null || mine === null) {
		return `Ties with ${recommendedName} on every measure`;
	}
	const lead = `Ranked below ${recommendedName}:`;
	if (theirs === null) {
		return `${lead} no usable forecast, so its avg. risk is unknown`;
	}
	if (criterion === "trip_time") {
		const slower = `${formatDurationDifference(theirs - mine)} slower`;
		return noRiskToCompare(recommended, other)
			? `${lead} ${slower} — ${NOT_COMPARED}`
			: `${lead} same risk, ${slower}`;
	}
	if (criterion === "average_risk") {
		return `${lead} avg. risk ${risk(theirs)}, against ${risk(mine)}`;
	}
	const level = MILE_LEVELS[criterion];
	const [few, more] = formatMileCountPair(mine, theirs);
	return `${lead} ${more} mi ${level}, against ${mine === 0 ? "none" : `${few} mi`}`;
}

/**
 * The one fact a Route loses on, short enough for a chip on its card:
 * "75 mi No Travel", "Avg. risk +0.05", "22 min slower".
 */
function lossChip(comparison: Comparison): LossChip {
	const {
		criterion,
		recommended_value: mine,
		other_value: theirs,
	} = comparison;
	const plain = (label: string): LossChip => ({ label, level: null });
	if (criterion === null || mine === null)
		return plain("Ties on every measure");
	if (theirs === null) return plain("No usable forecast");
	if (criterion === "trip_time") {
		return plain(`${formatDurationDifference(theirs - mine)} slower`);
	}
	if (criterion === "average_risk") {
		// The difference between the two values as shown, to the hundredth.
		const hundredths = Math.round(theirs * 100) - Math.round(mine * 100);
		return plain(
			hundredths < 1
				? "Avg. risk +<0.01"
				: `Avg. risk +${(hundredths / 100).toFixed(2)}`,
		);
	}
	const [, more] = formatMileCountPair(mine, theirs);
	return {
		label: `${more} mi ${MILE_LEVELS[criterion]}`,
		level: MILE_RISK[criterion],
	};
}

const NOT_COMPARED = "risk couldn't be compared";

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
