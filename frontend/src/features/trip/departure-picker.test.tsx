import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeparturePicker } from "./departure-picker";

const browserZone = process.env.TZ;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	process.env.TZ = "America/Denver";
	// Mon 21 Dec 2026, 12:30 in Denver: the window opens today at 06:30
	// (an hour ago at UTC-12) and closes on Tue 5 Jan at 09:30.
	vi.setSystemTime(new Date(2026, 11, 21, 12, 30));
});

afterEach(() => {
	vi.useRealTimers();
	process.env.TZ = browserZone;
});

function renderPicker(initial: string, originZone?: string) {
	const onChange = vi.fn();
	function Harness() {
		const [value, setValue] = useState(initial);
		return (
			<>
				<label htmlFor="departure_time">Departure Time</label>
				<DeparturePicker
					id="departure_time"
					value={value}
					onChange={(next) => {
						onChange(next);
						setValue(next);
					}}
					onBlur={() => {}}
					originZone={originZone}
				/>
			</>
		);
	}
	render(<Harness />);
	return { onChange, user: userEvent.setup() };
}

const trigger = () => screen.getByRole("combobox", { name: "Departure Time" });
const days = () => screen.getByRole("listbox", { name: "Day" });
const times = () => screen.getByRole("listbox", { name: "Time" });
const day = (name: string) => within(days()).getByRole("option", { name });
const time = (name: string) => within(times()).getByRole("option", { name });
const selected = (list: HTMLElement) =>
	within(list).getByRole("option", { selected: true });

describe("DeparturePicker", () => {
	it("reads the chosen day and time on a collapsed trigger", () => {
		renderPicker("2026-12-22T08:00");

		expect(trigger()).toHaveTextContent("Tue 22 Dec, 8:00 AM");
		expect(trigger()).toHaveAttribute("aria-expanded", "false");
	});

	it("names the days relative to the Origin's today once its zone is known", async () => {
		const { user } = renderPicker("2026-12-22T08:00", "America/New_York");

		// 14:30 in New York.
		expect(trigger()).toHaveTextContent("Tomorrow, 8:00 AM");
		await user.click(trigger());
		expect(within(days()).getAllByRole("option")[0]).toHaveAccessibleName(
			"Today, Mon 21 Dec",
		);
	});

	it("lists the window's days and the chosen day's times, the value selected", async () => {
		const { user } = renderPicker("2026-12-22T08:00");

		await user.click(trigger());

		const dayOptions = within(days()).getAllByRole("option");
		expect(dayOptions).toHaveLength(16);
		expect(dayOptions[0]).toHaveAccessibleName("Mon 21 Dec");
		expect(dayOptions[15]).toHaveAccessibleName("Tue 5 Jan");
		expect(selected(days())).toHaveAccessibleName("Tue 22 Dec");
		expect(within(times()).getAllByRole("option")).toHaveLength(96);
		expect(selected(times())).toHaveAccessibleName("8:00 AM");
	});

	it("writes the picked time and closes, focus back on the trigger", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:00");

		await user.click(trigger());
		await user.click(time("9:30 AM"));

		expect(onChange).toHaveBeenLastCalledWith("2026-12-22T09:30");
		await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
		expect(trigger()).toHaveTextContent("Tue 22 Dec, 9:30 AM");
		expect(trigger()).toHaveFocus();
	});

	it("keeps the time on a picked day, staying open for the time", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:00");

		await user.click(trigger());
		await user.click(day("Mon 28 Dec"));

		expect(onChange).toHaveBeenLastCalledWith("2026-12-28T08:00");
		expect(selected(days())).toHaveAccessibleName("Mon 28 Dec");
		expect(selected(times())).toHaveAccessibleName("8:00 AM");
	});

	it("moves a time the picked day doesn't allow to the nearest one it does", async () => {
		const { user, onChange } = renderPicker("2026-12-22T05:00");

		await user.click(trigger());
		await user.click(day("Mon 21 Dec"));

		expect(onChange).toHaveBeenLastCalledWith("2026-12-21T06:30");
		expect(selected(times())).toHaveAccessibleName("6:30 AM");
	});

	it("disables the times outside the window", async () => {
		const { user, onChange } = renderPicker("2026-12-21T15:00");

		await user.click(trigger());

		expect(time("6:15 AM")).toHaveAttribute("aria-disabled", "true");
		expect(time("6:30 AM")).not.toHaveAttribute("aria-disabled");
		await user.click(time("6:15 AM"));
		expect(onChange).not.toHaveBeenCalled();
	});

	it("shows a value off the quarter hours as selected", async () => {
		const { user } = renderPicker("2026-12-23T09:07");

		expect(trigger()).toHaveTextContent("Wed 23 Dec, 9:07 AM");
		await user.click(trigger());

		expect(selected(times())).toHaveAccessibleName("9:07 AM");
	});

	it("is driven from the keyboard", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:00");

		trigger().focus();
		await user.keyboard("{ArrowDown}");
		await waitFor(() => expect(day("Tue 22 Dec")).toHaveFocus());

		await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
		expect(onChange).toHaveBeenLastCalledWith("2026-12-24T08:00");
		await user.keyboard("{Home}");
		expect(day("Mon 21 Dec")).toHaveFocus();
		await user.keyboard("{Enter}");
		expect(onChange).toHaveBeenLastCalledWith("2026-12-21T08:00");

		await user.tab();
		expect(time("8:00 AM")).toHaveFocus();
		// Home skips the times before the window opens.
		await user.keyboard("{Home}");
		expect(time("6:30 AM")).toHaveFocus();
		await user.keyboard("{ArrowUp}");
		expect(time("6:30 AM")).toHaveFocus();
		await user.keyboard("{End}");
		expect(time("11:45 PM")).toHaveFocus();
		await user.keyboard("{ArrowUp}{Enter}");

		expect(onChange).toHaveBeenLastCalledWith("2026-12-21T23:30");
		await waitFor(() => expect(trigger()).toHaveFocus());
		expect(trigger()).toHaveAttribute("aria-expanded", "false");
	});

	it("closes on Escape without changing the value, focus back on the trigger", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:00");

		await user.click(trigger());
		await user.keyboard("{Escape}");

		await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
		expect(trigger()).toHaveFocus();
		expect(onChange).not.toHaveBeenCalled();
	});
});
