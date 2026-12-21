import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLAN_STAGES, PlanProgress, stageAt } from "./plan-progress";

describe("stageAt", () => {
	it("walks through the stages and then waits on the last one", () => {
		expect(PLAN_STAGES).toEqual([
			"Finding routes",
			"Sampling weather",
			"Scoring risk",
		]);
		expect([0, 1999, 2000, 5999, 6000, 60_000].map(stageAt)).toEqual([
			0, 0, 1, 1, 2, 2,
		]);
	});
});

describe("PlanProgress", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("announces the current stage as time passes", () => {
		render(<PlanProgress />);
		const status = screen.getByRole("status");

		expect(status).toHaveTextContent("Finding routes");
		expect(status).not.toHaveTextContent("Sampling weather");
		act(() => vi.advanceTimersByTime(2500));
		expect(status).toHaveTextContent("Sampling weather");
		act(() => vi.advanceTimersByTime(4000));
		expect(status).toHaveTextContent("Scoring risk");
	});

	it("shows only the current stage, not the list of them", () => {
		render(<PlanProgress />);

		expect(screen.getByRole("status")).toHaveTextContent(/^Finding routes…$/);
		expect(screen.queryByText("Scoring risk")).toBeNull();
	});
});
