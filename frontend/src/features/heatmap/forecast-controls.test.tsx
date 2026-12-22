import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
	createPlanViewStore,
	PlanViewProvider,
	type PlanViewState,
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
	// The hours since departure as a quiet pill, then the Origin's clock.
	expect(screen.getByRole("status")).toHaveTextContent(
		"+13h · Thu 9:00 PM MDT",
	);

	await userEvent.click(screen.getByRole("button", { name: "Pause" }));

	expect(store.get()).toMatchObject({ hour: 13, playing: false });
	const slider = screen.getByRole("slider", { name: "Forecast Hour" });
	expect(slider).toHaveAttribute("aria-valuenow", "13");
	expect(slider).toHaveAttribute("aria-valuetext", "+13h · Thu 9:00 PM MDT");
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

it("marks every 6 hours under the slider and names every 12, short, the ends flush with its ends", () => {
	renderControls(false);
	const scale = screen
		.getByRole("group", { name: "Forecast controls" })
		.querySelector<HTMLElement>("[data-hour-scale]");
	if (!scale) throw new Error("no hour scale");

	const labels = [...scale.querySelectorAll("[data-hour-label]")];
	expect(labels.map((label) => label.textContent)).toEqual([
		"0h",
		"12h",
		"24h",
		"36h",
		"48h",
	]);
	expect(labels[0]).toHaveAttribute("data-hour-label", "start");
	expect(labels[4]).toHaveAttribute("data-hour-label", "end");
	expect(scale.querySelectorAll("[data-hour-tick]")).toHaveLength(9);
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

it("on a phone narrower than 420 px, chooses the layer from one compact menu beside the hour", async () => {
	vi.stubGlobal(
		"matchMedia",
		vi.fn((query: string) => ({
			matches: ["(max-width: 767px)", "(max-width: 419px)"].includes(query),
			addEventListener: () => {},
			removeEventListener: () => {},
		})),
	);
	// Not playing: the menu may animate in on real frames.
	vi.stubGlobal("requestAnimationFrame", (step: FrameRequestCallback) =>
		setTimeout(() => step(performance.now()), 0),
	);
	const user = userEvent.setup();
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
	expect(
		screen.queryByRole("group", { name: "Heatmap layer" }),
	).not.toBeInTheDocument();
	const layer = screen.getByRole("button", { name: "Heatmap layer: Risk" });
	expect(layer).toHaveTextContent("Risk");

	await user.click(layer);
	const options = await screen.findAllByRole("menuitemradio");
	expect(options.map((option) => option.textContent)).toEqual([
		"Risk",
		"Wind",
		"Rain",
		"Snow",
		"Off",
	]);
	expect(options[0]).toHaveAttribute("aria-checked", "true");
	await user.click(screen.getByRole("menuitemradio", { name: "Wind" }));

	expect(store.get().layer).toBe("wind");
	expect(
		screen.getByRole("button", { name: "Heatmap layer: Wind" }),
	).toHaveTextContent("Wind");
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

function renderLayer(layer: PlanViewState["layer"]) {
	render(
		<TooltipProvider delay={0}>
			<PlanViewProvider store={createPlanViewStore({ layer })}>
				<ForecastControls
					departureUtc="2026-03-12T14:00:00Z"
					originZone="America/Denver"
					weather="ready"
				/>
			</PlanViewProvider>
		</TooltipProvider>,
	);
}

describe("the colour strip beside the layer choice", () => {
	it("on Risk, lists the Risk Levels as swatches, each named in a tooltip", async () => {
		renderLayer("risk");

		const strip = screen.getByRole("region", {
			name: "Heatmap: Risk for this load",
		});
		const levels = within(strip).getByRole("list", { name: "Risk Level" });
		expect(
			within(levels)
				.getAllByRole("img")
				.map((swatch) => swatch.getAttribute("aria-label")),
		).toEqual(["Low", "Moderate", "High", "Severe", "No Travel", "Unknown"]);

		await userEvent.hover(within(levels).getByRole("img", { name: "Severe" }));
		expect(
			await screen.findByText("Severe", { ignore: "[aria-label]" }),
		).toBeVisible();
	});

	it("on Risk, names its two ends, Low and No Travel, beside the swatches", () => {
		renderLayer("risk");

		const strip = screen.getByRole("region", {
			name: "Heatmap: Risk for this load",
		});
		expect(strip).toHaveTextContent(/^Low\s*No Travel$/);
	});

	it("takes one Tab stop and moves between the levels by arrow key, naming each", async () => {
		renderLayer("risk");
		const levels = screen.getByRole("list", { name: "Risk Level" });

		// Past Play and the layer choice (one stop as a group).
		await userEvent.tab();
		await userEvent.tab();
		await userEvent.tab();
		expect(within(levels).getByRole("img", { name: "Low" })).toHaveFocus();
		await userEvent.keyboard("{ArrowRight}");
		expect(within(levels).getByRole("img", { name: "Moderate" })).toHaveFocus();
		expect(
			await screen.findByText("Moderate", { ignore: "[aria-label]" }),
		).toBeVisible();
		await userEvent.keyboard("{End}");
		expect(within(levels).getByRole("img", { name: "Unknown" })).toHaveFocus();
		await userEvent.tab();
		expect(screen.getByRole("slider", { name: "Forecast Hour" })).toHaveFocus();
	});

	it.each([
		["wind", "Wind", ["25", "35", "45", "55"], "mph"],
		["rain", "Rain", ["0.1", "0.25", "0.5", "1"], "in/hr"],
		["snow", "Snow", ["0.5", "1", "2", "3"], "in/hr"],
	] as const)("on %s, shows the banded scale with its thresholds, unit and a no-data swatch", (layer, name, ticks, unit) => {
		renderLayer(layer);

		const strip = screen.getByRole("region", { name: `Heatmap: ${name}` });
		expect(
			within(strip)
				.getAllByTestId("tick")
				.map((tick) => tick.textContent),
		).toEqual(ticks);
		expect(within(strip).getByText(unit)).toBeVisible();
		expect(within(strip).getByRole("img", { name: "No data" })).toBeVisible();
	});

	it("is gone while the heatmap is Off, its room kept so the layer choice stays put", () => {
		renderLayer("off");

		expect(
			screen.queryByRole("region", { name: /^Heatmap:/ }),
		).not.toBeInTheDocument();
		const room = document.querySelector("[data-legend-strip]");
		expect(room).toHaveAttribute("aria-hidden", "true");
		expect(room).toBeEmptyDOMElement();
	});
});

it.each([
	["loading", "Loading weather…"],
	["failed", "Weather layer unavailable"],
	["empty", "No weather layer for this Plan"],
] as const)("notes weather that is %s in a few words", (weather, note) => {
	render(
		<PlanViewProvider store={createPlanViewStore()}>
			<ForecastControls
				departureUtc="2026-03-12T14:00:00Z"
				originZone="America/Denver"
				weather={weather}
			/>
		</PlanViewProvider>,
	);

	expect(screen.getByText(note)).toBeVisible();
});
