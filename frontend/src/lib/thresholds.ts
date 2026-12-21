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
 * The Risk Level sustained wind has on its own, before the Load Rules: bands
 * are lower-edge inclusive, so 45 mph is Severe and 55 mph No Travel.
 */
export function windBandLevel(mph: number): RiskLevel {
	const band = THRESHOLDS.wind.filter((edge) => mph >= edge).length;
	return RISK_LEVELS[band];
}
