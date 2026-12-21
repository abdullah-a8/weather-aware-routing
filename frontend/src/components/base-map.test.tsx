import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BaseMap } from "./base-map";
import { ThemeProvider } from "./theme-provider";
import { TooltipProvider } from "./ui/tooltip";

/** The props BaseMap last gave the map. */
const mapProps = vi.hoisted(() => ({
	current: {} as {
		attributionControl?: { compact?: boolean; customAttribution?: string };
	},
}));

vi.mock("@/components/ui/map", async () => {
	const mock = await import("@/test/map-mock");
	return {
		...mock,
		Map: (props: typeof mapProps.current & { children?: ReactNode }) => {
			mapProps.current = props;
			return <mock.Map>{props.children}</mock.Map>;
		},
	};
});

function renderMap() {
	return render(
		<ThemeProvider>
			<TooltipProvider delay={0}>
				<BaseMap />
			</TooltipProvider>
		</ThemeProvider>,
	);
}

afterEach(() => {
	localStorage.clear();
	document.documentElement.className = "";
});

describe("BaseMap", () => {
	it("puts the theme toggle in the map's control stack", () => {
		renderMap();

		const controls = screen.getByTestId("map-controls");
		expect(
			within(controls).getByRole("button", { name: /^Switch to \w+ theme$/ }),
		).toBeInTheDocument();
	});

	it("credits every data source, linked, in the map's compact attribution control", () => {
		renderMap();

		const { attributionControl } = mapProps.current;
		expect(attributionControl?.compact).toBe(true);
		const credits = document.createElement("div");
		credits.innerHTML = attributionControl?.customAttribution ?? "";
		const link = (name: string) => within(credits).getByRole("link", { name });
		expect(link("Weather data by Open-Meteo.com")).toHaveAttribute(
			"href",
			"https://open-meteo.com/",
		);
		expect(link("Routes and places by HERE")).toHaveAttribute(
			"href",
			"https://www.here.com/",
		);
		expect(link("OpenFreeMap")).toHaveAttribute(
			"href",
			"https://openfreemap.org/",
		);
		expect(link("© OpenMapTiles")).toHaveAttribute(
			"href",
			"https://www.openmaptiles.org/",
		);
		expect(link("© OpenStreetMap contributors")).toHaveAttribute(
			"href",
			"https://www.openstreetmap.org/copyright",
		);
		const links = within(credits).getAllByRole("link");
		// In this order, each opening in a new tab.
		expect(links.map((a) => a.textContent)).toEqual([
			"Weather data by Open-Meteo.com",
			"Routes and places by HERE",
			"OpenFreeMap",
			"© OpenMapTiles",
			"© OpenStreetMap contributors",
		]);
		for (const a of links) expect(a).toHaveAttribute("target", "_blank");
	});
});
