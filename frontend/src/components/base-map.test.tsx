import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BaseMap } from "./base-map";
import { ThemeProvider } from "./theme-provider";
import { TooltipProvider } from "./ui/tooltip";

vi.mock("@/components/ui/map", () => import("@/test/map-mock"));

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
			within(controls).getByRole("button", { name: "Switch to light theme" }),
		).toBeInTheDocument();
	});
});
