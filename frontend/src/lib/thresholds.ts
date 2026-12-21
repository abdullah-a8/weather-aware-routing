import type { RiskFactor } from "@/api/types";
import { RISK_LEVELS, type RiskLevel } from "./risk";

/**
 * Lower edges of Moderate, High, Severe and No Travel for each Risk Factor,
 * from the spec. The map legend marks them; the Plan's Risk Levels themselves
 * always come from the API.
 */
export const THRESHOLDS: Record<RiskFactor, readonly number[]> = {
	wind: [25, 35, 45, 55],
	rain: [0.1, 0.25, 0.5, 1],
	snow: [0.5, 1, 2, 3],
};

/**
 * The Risk Level a value has on its own, before the Load Rules. Bands are
 * lower-edge inclusive (45 mph is Severe, 55 mph No Travel), except that rain
 * and snow exactly at the top edge are still Severe: No Travel is "more than".
 */
export function bandLevel(factor: RiskFactor, value: number): RiskLevel {
	const edges = THRESHOLDS[factor];
	const top = edges.length - 1;
	const band = edges.filter((edge, i) =>
		factor !== "wind" && i === top ? value > edge : value >= edge,
	).length;
	return RISK_LEVELS[band];
}

/** The Risk Level sustained wind has on its own, before the Load Rules. */
export function windBandLevel(mph: number): RiskLevel {
	return bandLevel("wind", mph);
}
