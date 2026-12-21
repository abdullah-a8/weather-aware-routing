import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	RISK_LEVELS,
	RISK_STATUSES,
	type RiskStatus,
	riskColor,
	riskColorExpression,
	riskCssVar,
	riskLabel,
	riskScore,
} from "./risk";

describe("risk scale", () => {
	it("orders the Risk Levels from least to most dangerous, with Unknown last and apart", () => {
		expect(RISK_LEVELS.map(riskLabel)).toEqual([
			"Low",
			"Moderate",
			"High",
			"Severe",
			"No Travel",
		]);
		expect(RISK_STATUSES.map(riskLabel)).toEqual([
			"Low",
			"Moderate",
			"High",
			"Severe",
			"No Travel",
			"Unknown",
		]);
	});

	it("scores Risk Levels 0 to 4 and gives Unknown no score", () => {
		expect(RISK_STATUSES.map(riskScore)).toEqual([0, 1, 2, 3, 4, null]);
	});

	it.each([
		"light",
		"dark",
	] as const)("gives every status its own colour in the %s theme", (theme) => {
		const colours = RISK_STATUSES.map((status) => riskColor(status, theme));
		expect(new Set(colours).size).toBe(RISK_STATUSES.length);
		for (const colour of colours) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
	});

	it.each([
		"light",
		"dark",
	] as const)("paints Unknown a neutral grey in the %s theme", (theme) => {
		const [r, g, b] = channels(riskColor("unknown", theme));
		expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(8);
	});

	it("names a CSS variable per status", () => {
		expect(riskCssVar("no_travel")).toBe("var(--risk-no-travel)");
		expect(riskCssVar("low")).toBe("var(--risk-low)");
	});

	it.each([
		["light", ":root"],
		["dark", ".dark"],
	] as const)("matches the %s colours declared in styles.css", (theme, selector) => {
		const block = cssBlock(styles, selector);
		for (const status of RISK_STATUSES) {
			const name = riskCssVar(status).slice(4, -1);
			expect(declaredValue(block, name), name).toBe(riskColor(status, theme));
		}
	});

	it("builds a MapLibre expression that colours each status and falls back to Unknown", () => {
		const expression = riskColorExpression("dark", "level");
		const statuses: (RiskStatus | "garbage")[] = [...RISK_STATUSES, "garbage"];
		for (const status of statuses) {
			const expected = riskColor(
				status === "garbage" ? "unknown" : status,
				"dark",
			);
			expect(evaluateMatch(expression, { level: status })).toBe(expected);
		}
	});
});

// Vitest stubs CSS imports (even `?raw`), so read the stylesheet from disk.
const styles = readFileSync(join(__dirname, "../styles.css"), "utf8");

function channels(hex: string): [number, number, number] {
	return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [
		number,
		number,
		number,
	];
}

function cssBlock(css: string, selector: string): string {
	const start = css.indexOf(`${selector} {`);
	if (start === -1) throw new Error(`no ${selector} block`);
	return css.slice(start, css.indexOf("}", start));
}

function declaredValue(block: string, name: string): string | undefined {
	return block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
}

/** Interprets `["match", ["get", prop], k1, v1, ..., fallback]` for one feature. */
function evaluateMatch(
	expression: unknown,
	properties: Record<string, string>,
): unknown {
	const [op, [get, prop], ...rest] = expression as [
		string,
		[string, string],
		...unknown[],
	];
	expect(op).toBe("match");
	expect(get).toBe("get");
	const fallback = rest.at(-1);
	for (let i = 0; i < rest.length - 1; i += 2) {
		const keys = rest[i];
		const hit = Array.isArray(keys)
			? keys.includes(properties[prop])
			: keys === properties[prop];
		if (hit) return rest[i + 1];
	}
	return fallback;
}
