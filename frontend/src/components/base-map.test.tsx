import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BaseMap } from "./base-map";
import { ThemeProvider } from "./theme-provider";
import { TooltipProvider } from "./ui/tooltip";

/** The props BaseMap last gave the map. */
const mapProps = vi.hoisted(() => ({
	current: {} as {
		attributionControl?: unknown;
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

	it("credits every data source behind an ⓘ in the control stack, collapsed until clicked", async () => {
		renderMap();
		// MapLibre's own control is off: the ⓘ here carries every credit.
		expect(mapProps.current.attributionControl).toBe(false);
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
		const controls = screen.getByTestId("map-controls");
		const button = within(controls).getByRole("button", {
			name: "Map credits",
		});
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
});
