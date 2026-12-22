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
const time = () => screen.getByLabelText("Time");
const month = (name: string) => screen.getByRole("grid", { name });
/** A day's button, by its full date, e.g. "December 22nd, 2026". */
const day = (date: string) =>
	screen.getByRole("button", { name: new RegExp(date) });
const selectedDay = () =>
	within(screen.getByRole("gridcell", { selected: true })).getByRole("button");

describe("DeparturePicker", () => {
	it("reads the chosen day and time on a collapsed trigger", () => {
		renderPicker("2026-12-22T08:00");

		expect(trigger()).toHaveTextContent("Tue 22 Dec, 8:00 AM");
		expect(trigger()).toHaveAttribute("aria-expanded", "false");
	});

	it("opens on the chosen day's month and time, saying whose clock it is", async () => {
		const { user } = renderPicker("2026-12-22T08:00");

		await user.click(trigger());

		expect(month("December 2026")).toBeVisible();
		expect(selectedDay()).toHaveAccessibleName(/^Tuesday, December 22nd, 2026/);
		expect(time()).toHaveValue("08:00");
		expect(time()).toHaveAccessibleDescription("Origin's local time");
	});

	it("allows only the window's days, and only its months", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:00");
		await user.click(trigger());

		expect(day("December 20th, 2026")).toBeDisabled();
		expect(day("December 21st, 2026")).toBeEnabled();
		await user.click(day("December 20th, 2026"));
		expect(onChange).not.toHaveBeenCalled();
		const previous = screen.getByRole("button", { name: /Previous Month/ });
		const next = screen.getByRole("button", { name: /Next Month/ });
		expect(previous).toHaveAttribute("aria-disabled", "true");

		await user.click(next);

		expect(month("January 2027")).toBeVisible();
		expect(day("January 5th, 2027")).toBeEnabled();
		expect(day("January 6th, 2027")).toBeDisabled();
		expect(next).toHaveAttribute("aria-disabled", "true");
	});

	it("keeps the time on a picked day, staying open for the time", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:05");

		await user.click(trigger());
		await user.click(day("December 28th, 2026"));

		expect(onChange).toHaveBeenLastCalledWith("2026-12-28T08:05");
		expect(selectedDay()).toHaveAccessibleName(/December 28th, 2026/);
		expect(time()).toHaveValue("08:05");
	});

	it("moves a time the picked day doesn't allow to the nearest one it does", async () => {
		const { user, onChange } = renderPicker("2026-12-22T05:00");

		await user.click(trigger());
		await user.click(day("December 21st, 2026"));

		expect(onChange).toHaveBeenLastCalledWith("2026-12-21T06:30");
		expect(time()).toHaveValue("06:30");
	});

	it("writes the time typed, to the minute, and closes on Enter, focus back on the trigger", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:00");

		await user.click(trigger());
		await user.clear(time());
		await user.type(time(), "09:07");
		expect(onChange).toHaveBeenLastCalledWith("2026-12-22T09:07");
		expect(trigger()).toHaveAttribute("aria-expanded", "true");
		await user.keyboard("{Enter}");

		await waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
		expect(trigger()).toHaveTextContent("Tue 22 Dec, 9:07 AM");
		await waitFor(() => expect(trigger()).toHaveFocus());
	});

	it("keeps the picked day through a time the browser's own clocks skip", async () => {
		// Nuuk skips 11 PM to midnight on 27 Mar 2027; the Origin may not.
		process.env.TZ = "America/Nuuk";
		vi.setSystemTime(new Date(Date.UTC(2027, 2, 20, 19, 30)));
		const { user, onChange } = renderPicker("2027-03-21T08:00");

		await user.click(trigger());
		await user.click(day("March 27th, 2027"));
		await user.clear(time());
		await user.type(time(), "23:30");
		expect(onChange).toHaveBeenLastCalledWith("2027-03-27T23:30");
		expect(time()).toHaveValue("23:30");
		await user.clear(time());
		await user.type(time(), "22:30");

		expect(onChange).toHaveBeenLastCalledWith("2027-03-27T22:30");
		expect(selectedDay()).toHaveAccessibleName(/March 27th, 2027/);
	});

	it("keeps the last time while the field is cleared, asking for one, and writes nothing", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:00");

		await user.click(trigger());
		await user.clear(time());

		expect(time()).toHaveValue("");
		expect(time()).toBeInvalid();
		expect(time()).toHaveAccessibleDescription(
			"Origin's local time Enter a time",
		);
		expect(onChange).not.toHaveBeenCalled();
		expect(trigger()).toHaveTextContent("Tue 22 Dec, 8:00 AM");

		// A day picked meanwhile brings the time it kept back into the field.
		await user.click(day("December 23rd, 2026"));
		expect(onChange).toHaveBeenLastCalledWith("2026-12-23T08:00");
		expect(time()).toHaveValue("08:00");
		expect(time()).toBeValid();
	});

	it("keeps a time outside the window as typed, saying what is wrong with it", async () => {
		const { user, onChange } = renderPicker("2026-12-21T15:00");

		await user.click(trigger());
		await user.clear(time());
		await user.type(time(), "06:29");

		expect(onChange).toHaveBeenLastCalledWith("2026-12-21T06:29");
		expect(time()).toHaveValue("06:29");
		expect(time()).toBeInvalid();
		expect(time()).toHaveAccessibleDescription(
			"Origin's local time Can't be more than an hour ago",
		);
	});

	it("keeps a time the Origin's clocks skip as typed, saying so once its zone is known", async () => {
		vi.setSystemTime(new Date(Date.UTC(2027, 2, 10, 19)));
		const { user, onChange } = renderPicker(
			"2027-03-14T08:00",
			"America/Denver",
		);

		await user.click(trigger());
		await user.clear(time());
		await user.type(time(), "02:30");

		expect(onChange).toHaveBeenLastCalledWith("2027-03-14T02:30");
		expect(time()).toHaveValue("02:30");
		expect(time()).toHaveAccessibleDescription(
			"Origin's local time Clocks skip this time that day",
		);
	});

	it("marks the Origin's today, not the browser's, once its zone is known", async () => {
		// 01:00 on Tue 22 Dec in Kiritimati (UTC+14) is 01:00 on Mon 21 Dec
		// in Honolulu (UTC-10).
		process.env.TZ = "Pacific/Kiritimati";
		vi.setSystemTime(new Date(Date.UTC(2026, 11, 21, 11)));
		const { user } = renderPicker("2026-12-22T08:00", "Pacific/Honolulu");

		expect(trigger()).toHaveTextContent("Tomorrow, 8:00 AM");
		await user.click(trigger());

		expect(screen.getByRole("button", { name: /^Today/ })).toHaveAccessibleName(
			"Today, Monday, December 21st, 2026",
		);
	});

	it("marks no day as today while the Origin's zone is unknown", async () => {
		const { user } = renderPicker("2026-12-22T08:00");

		await user.click(trigger());

		expect(screen.queryByRole("button", { name: /^Today/ })).toBeNull();
	});

	it.each([
		// The clocks skip midnight that day in the browser's zone.
		["America/Santiago", [2026, 9, 1], "2026-09-05", "September 6th", "06"],
		// They go forward, then back, at the Origin.
		["Pacific/Kiritimati", [2027, 3, 10], "2027-03-13", "March 14th", "14"],
		["Pacific/Auckland", [2026, 10, 25], "2026-10-31", "November 1st", "01"],
	] as const)("writes the day clicked with the browser in %s, over a clock change", async (zone, today, from, clicked, date) => {
		process.env.TZ = zone;
		vi.setSystemTime(new Date(Date.UTC(today[0], today[1] - 1, today[2], 12)));
		const { user, onChange } = renderPicker(`${from}T08:00`, "America/Denver");

		await user.click(trigger());
		await user.click(day(`${clicked}, ${today[0]}`));

		expect(onChange).toHaveBeenLastCalledWith(
			expect.stringMatching(new RegExp(`-${date}T08:00$`)),
		);
		expect(selectedDay()).toHaveAccessibleName(new RegExp(clicked));
	});

	it("is driven from the keyboard", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:00");

		trigger().focus();
		await user.keyboard("{ArrowDown}");
		await waitFor(() => expect(day("December 22nd, 2026")).toHaveFocus());

		await user.keyboard("{ArrowRight}{ArrowDown}{Enter}");
		expect(onChange).toHaveBeenLastCalledWith("2026-12-30T08:00");
		// On into January, which the grid follows.
		await user.keyboard("{ArrowRight}{ArrowRight}{Enter}");
		expect(month("January 2027")).toBeVisible();
		expect(onChange).toHaveBeenLastCalledWith("2027-01-01T08:00");

		await user.tab();
		expect(time()).toHaveFocus();
	});

	it("closes on Escape without changing the value, focus back on the trigger", async () => {
		const { user, onChange } = renderPicker("2026-12-22T08:00");

		await user.click(trigger());
		await user.keyboard("{Escape}");

		await waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
		await waitFor(() => expect(trigger()).toHaveFocus());
		expect(onChange).not.toHaveBeenCalled();
	});
});
