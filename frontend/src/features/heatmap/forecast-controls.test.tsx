import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
