import { describe, expect, it } from "vitest";
import { riskColor } from "@/lib/risk";
import { bandOf, colourOf, HEATMAP_SCALES } from "./scales";

describe("bandOf", () => {
	it("puts wind in the spec's bands, lower edge inclusive", () => {
		expect(
			[0, 24.9, 25, 34.9, 35, 44.9, 45, 54.9, 55, 80].map((v) =>
				bandOf("wind", v),
			),
		).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
	});

	it("keeps exactly 1.00 in/hr of rain Severe: only more than that is No Travel", () => {
		expect(
			[0.09, 0.1, 0.25, 0.5, 1, 1.01].map((v) => bandOf("rain", v)),
		).toEqual([0, 1, 2, 3, 3, 4]);
	});

	it("keeps exactly 3.0 in/hr of snow Severe", () => {
		expect([0.49, 0.5, 1, 2, 3, 3.01].map((v) => bandOf("snow", v))).toEqual([
			0, 1, 2, 3, 3, 4,
		]);
	});

	it("rounds an interpolated Risk Level to the nearest level", () => {
		expect(
			[0, 0.49, 0.5, 1.49, 1.5, 3.6, 4].map((v) => bandOf("risk", v)),
		).toEqual([0, 0, 1, 1, 2, 4, 4]);
	});
});

describe("colourOf", () => {
	it("paints the risk layer in the Risk Level colours of the theme", () => {
		const [r, g, b] = colourOf("risk", 3, "dark");
		const hex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
		expect(hex).toBe(riskColor("severe", "dark"));
	});

	it("lets calm weather fade to nothing so the basemap shows through", () => {
		expect(colourOf("wind", 0, "dark")[3]).toBe(0);
		expect(colourOf("rain", 0, "light")[3]).toBe(0);
		expect(colourOf("wind", 20, "dark")[3]).toBeGreaterThan(0);
		expect(colourOf("wind", 20, "dark")[3]).toBeLessThan(
			colourOf("wind", 25, "dark")[3],
		);
	});

	it("shades across a band edge in proportion to it, halfway at the threshold", () => {
		const rain = (v: number) => colourOf("rain", v, "light");
		// Solid High well inside its band, shading towards Severe near 0.50.
		expect(rain(0.32)).toEqual(rain(0.35));
		expect(rain(0.45)).not.toEqual(rain(0.35));
		expect(rain(0.5)[3]).toBeGreaterThan(rain(0.45)[3]);
		expect(rain(0.5)[3]).toBeLessThan(rain(0.7)[3]);
		// Wind shades over a few mph either side of 45.
		const wind = (v: number) => colourOf("wind", v, "light");
		expect(wind(43)).not.toEqual(wind(40));
		expect(wind(38)).toEqual(wind(40));
	});

	it("gets more opaque with each band", () => {
		const alphas = [25, 35, 45, 55].map((v) => colourOf("wind", v, "light")[3]);
		expect([...alphas].sort((a, b) => a - b)).toEqual(alphas);
		expect(new Set(alphas).size).toBe(4);
	});
});

describe("HEATMAP_SCALES", () => {
	it("labels each layer with its unit and marks the spec thresholds", () => {
		expect(HEATMAP_SCALES.wind).toMatchObject({
			unit: "mph",
			ticks: [25, 35, 45, 55],
		});
		expect(HEATMAP_SCALES.rain).toMatchObject({
			unit: "in/hr",
			ticks: [0.1, 0.25, 0.5, 1],
		});
		expect(HEATMAP_SCALES.snow).toMatchObject({
			unit: "in/hr",
			ticks: [0.5, 1, 2, 3],
		});
	});
});
