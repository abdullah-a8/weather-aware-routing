import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeMap } from "@/test/fake-map";
import { BaseMap } from "./base-map";
import { ThemeProvider } from "./theme-provider";
import { TooltipProvider } from "./ui/tooltip";

/** The props BaseMap last gave the map; `fail` makes it throw like a GPU-less browser. */
const mapProps = vi.hoisted(() => ({
	current: {} as {
		attributionControl?: unknown;
	},
	fail: false,
	/** What `useMap` reports, when a test gives the map one. */
	context: null as Record<string, unknown> | null,
}));

vi.mock("@/components/ui/map", async () => {
	const mock = await import("@/test/map-mock");
	return {
		...mock,
		Map: (props: typeof mapProps.current & { children?: ReactNode }) => {
			if (mapProps.fail) throw new Error("WebGL is not supported");
			mapProps.current = props;
			return <mock.Map>{props.children}</mock.Map>;
		},
		useMap: () => {
			const fallback = mock.useMap();
			return mapProps.context ?? fallback;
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
	vi.useRealTimers();
	mapProps.fail = false;
	mapProps.context = null;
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

	it("on a phone, keeps the ⓘ credits in the control stack", () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn((query: string) => ({
				matches: query === "(max-width: 767px)",
				addEventListener: () => {},
				removeEventListener: () => {},
			})),
		);
		renderMap();

		const controls = screen.getByTestId("map-controls");
		expect(
			within(controls).getByRole("button", { name: "Map credits" }),
		).toBeInTheDocument();
		vi.unstubAllGlobals();
	});

	it("credits every data source behind an ⓘ in the map's corner, out of the control stack from tablets up, collapsed until clicked", async () => {
		renderMap();
		// MapLibre's own control is off: the ⓘ here carries every credit.
		expect(mapProps.current.attributionControl).toBe(false);
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
		const controls = screen.getByTestId("map-controls");
		expect(
			within(controls).queryByRole("button", { name: "Map credits" }),
		).not.toBeInTheDocument();
		const button = screen.getByRole("button", { name: "Map credits" });
		expect(button).toHaveAttribute("aria-expanded", "false");

		await userEvent.hover(button);
		expect(await screen.findByText("Map credits")).toBeVisible();
		await userEvent.click(button);

		const credits = await screen.findByRole("dialog", { name: "Map credits" });
		const links = within(credits).getAllByRole("link");
		// In this order, each opening in a new tab.
		expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
			["Weather data by Open-Meteo.com", "https://open-meteo.com/"],
			["Routes and places by HERE", "https://www.here.com/"],
			["OpenFreeMap", "https://openfreemap.org/"],
			["© OpenMapTiles", "https://www.openmaptiles.org/"],
			[
				"© OpenStreetMap contributors",
				"https://www.openstreetmap.org/copyright",
			],
		]);
		for (const a of links) {
			expect(a).toHaveAttribute("target", "_blank");
			expect(a).toHaveAttribute("rel", "noreferrer");
		}

		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	});

	it("falls back at once from a basemap style that failed before it was watched, not after the timeout", () => {
		vi.useFakeTimers();
		// MapLibre fired the style's error as the map was made, before any
		// child could listen: the map remembers it.
		mapProps.context = {
			map: new FakeMap(),
			isLoaded: false,
			styleFailed: true,
		};

		renderMap();

		expect(screen.getByText("Basemap unavailable")).toBeInTheDocument();
	});

	it("says in two short lines why there is no map where WebGL can't draw it", () => {
		mapProps.fail = true;
		vi.spyOn(console, "error").mockImplementation(() => {});

		renderMap();

		expect(screen.getByText("The map can't be shown")).toBeVisible();
		expect(
			screen.getByText("Turn on hardware acceleration to see it."),
		).toBeVisible();
		vi.restoreAllMocks();
	});
});
