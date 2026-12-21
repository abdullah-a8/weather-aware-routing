import type { ExpressionSpecification } from "maplibre-gl";

/**
 * The Risk Level scale, the single source for its order, labels and colours.
 * React reads the CSS variables (`riskCssVar`); MapLibre layers, which cannot
 * read CSS, take the hex values (`riskColor`, `riskColorExpression`). The two
 * are kept identical by a test against `styles.css`.
 *
 * Colours are a sequential scale chosen to stay distinguishable under
 * protanopia, deuteranopia and tritanopia (Low is blue, not green, so it never
 * pairs with red). Unknown is a neutral grey that sits apart from the scale.
 */
export const RISK_LEVELS = [
	"low",
	"moderate",
	"high",
	"severe",
	"no_travel",
] as const;

export type RiskLevel = (typeof RISK_LEVELS)[number];
/** A Checkpoint's status: a Risk Level, or Unknown when it has no usable forecast. */
export type RiskStatus = RiskLevel | "unknown";
export type Theme = "light" | "dark";

export const RISK_STATUSES: readonly RiskStatus[] = [...RISK_LEVELS, "unknown"];

const LABELS: Record<RiskStatus, string> = {
	low: "Low",
	moderate: "Moderate",
	high: "High",
	severe: "Severe",
	no_travel: "No Travel",
	unknown: "Unknown",
};

const COLOURS: Record<Theme, Record<RiskStatus, string>> = {
	light: {
		low: "#008cba",
		moderate: "#e3b831",
		high: "#e57c20",
		severe: "#cc3526",
		no_travel: "#8a1586",
		unknown: "#b5b7ba",
	},
	dark: {
		low: "#52c1e1",
		moderate: "#f2dd5a",
		high: "#f59740",
		severe: "#ed4c3a",
		no_travel: "#b334ad",
		unknown: "#5c5e60",
	},
};

export function riskLabel(status: RiskStatus): string {
	return LABELS[status];
}

/** Average Risk weights: Low 0 … No Travel 4. Unknown is excluded, so it has none. */
export function riskScore(status: RiskStatus): number | null {
	return status === "unknown" ? null : RISK_LEVELS.indexOf(status);
}

export function riskColor(status: RiskStatus, theme: Theme): string {
	return COLOURS[theme][status];
}

export function riskCssVar(status: RiskStatus): string {
	return `var(--risk-${status.replace("_", "-")})`;
}

/** A `fill-color`/`line-color` expression reading a feature's status property. */
export function riskColorExpression(
	theme: Theme,
	property = "risk",
): ExpressionSpecification {
	const c = COLOURS[theme];
	return [
		"match",
		["get", property],
		"low",
		c.low,
		"moderate",
		c.moderate,
		"high",
		c.high,
		"severe",
		c.severe,
		"no_travel",
		c.no_travel,
		c.unknown,
	];
}
