import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
	createPlanViewStore,
	PlanViewProvider,
} from "@/features/plan/plan-view-store";
import { ForecastControls } from "./forecast-controls";

beforeEach(() => {
	vi.stubGlobal(
		"matchMedia",
		vi.fn(() => ({ matches: false })),
	);
	// Playback holds still: the test sets the hour itself.
	vi.stubGlobal("requestAnimationFrame", vi.fn());
	vi.stubGlobal("cancelAnimationFrame", vi.fn());
});

afterEach(() => {
	vi.unstubAllGlobals();
});

it("pausing between hours snaps the map and the slider to the hour the label shows", async () => {
	const store = createPlanViewStore({ hour: 12.6, playing: true });
	render(
		<PlanViewProvider store={store}>
			<ForecastControls
				departureUtc="2026-03-12T14:00:00Z"
				originZone="America/Denver"
				weather="ready"
			/>
		</PlanViewProvider>,
	);
	expect(screen.getByRole("status")).toHaveTextContent("+13 h");

	await userEvent.click(screen.getByRole("button", { name: "Pause" }));

	expect(store.get()).toMatchObject({ hour: 13, playing: false });
	expect(screen.getByRole("slider", { name: "Forecast Hour" })).toHaveAttribute(
		"aria-valuenow",
		"13",
	);
});

function renderControls(playing: boolean) {
	render(
		<TooltipProvider delay={0}>
			<PlanViewProvider store={createPlanViewStore({ hour: 0, playing })}>
				<ForecastControls
					departureUtc="2026-03-12T14:00:00Z"
					originZone="America/Denver"
					weather="ready"
				/>
			</PlanViewProvider>
		</TooltipProvider>,
	);
}

it.each([
	[false, "Play the next 48 hours"],
	[true, "Pause"],
])("names playback in a tooltip (playing: %s)", async (playing, label) => {
	renderControls(playing);

	await userEvent.hover(screen.getByRole("button", { name: label }));

	expect(await screen.findByText(label)).toBeVisible();
});

it("explains the Risk layer and Off in tooltips instead of native titles", async () => {
	renderControls(false);
	const layers = screen.getByRole("group", { name: "Heatmap layer" });
	const risk = within(layers).getByRole("button", { name: "Risk" });
	const off = within(layers).getByRole("button", { name: "Off" });
	expect(risk).not.toHaveAttribute("title");
	expect(off).not.toHaveAttribute("title");

	await userEvent.hover(risk);
	expect(await screen.findByText("Risk for this load")).toBeVisible();

	await userEvent.hover(off);
	expect(await screen.findByText("Hide the heatmap")).toBeVisible();
});

it("chooses the layer from one segmented control at every width, no native select", async () => {
	const store = createPlanViewStore();
	render(
		<TooltipProvider delay={0}>
			<PlanViewProvider store={store}>
				<ForecastControls
					departureUtc="2026-03-12T14:00:00Z"
					originZone="America/Denver"
					weather="ready"
				/>
			</PlanViewProvider>
		</TooltipProvider>,
	);
	expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
	const layers = screen.getByRole("group", { name: "Heatmap layer" });
	expect(
		within(layers)
			.getAllByRole("button")
			.map((b) => b.textContent),
	).toEqual(["Risk", "Wind", "Rain", "Snow", "Off"]);

	await userEvent.click(within(layers).getByRole("button", { name: "Snow" }));

	expect(store.get().layer).toBe("snow");
	expect(within(layers).getByRole("button", { name: "Snow" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
});

it("tells the page its height, so the floating panel can stop above it, and takes it back when it goes", () => {
	vi.spyOn(
		HTMLFieldSetElement.prototype,
		"getBoundingClientRect",
	).mockReturnValue({ height: 108 } as DOMRect);
	const { container, unmount } = render(
		<PlanViewProvider store={createPlanViewStore()}>
			<ForecastControls
				departureUtc="2026-03-12T14:00:00Z"
				originZone="America/Denver"
				weather="ready"
			/>
		</PlanViewProvider>,
		{ container: document.body.appendChild(document.createElement("main")) },
	);
	const page = container as HTMLElement;

	expect(page.style.getPropertyValue("--forecast-bar-height")).toBe("108px");
	unmount();
	expect(page.style.getPropertyValue("--forecast-bar-height")).toBe("");
	page.remove();
	vi.restoreAllMocks();
});
