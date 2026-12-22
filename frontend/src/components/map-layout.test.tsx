import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapLayout, type SheetPoints } from "./map-layout";
import {
	useLowerSheet,
	useMapSheet,
	useSheetRider,
	useTopBar,
} from "./map-sheet";

const SHEET: SheetPoints = { peek: 252, half: 0.6, initial: "peek" };

/** What the map sees of the sheet: where it rests, and a way to lower it. */
function MapProbe() {
	const sheet = useMapSheet();
	const lower = useLowerSheet();
	const rider = useSheetRider();
	return (
		<>
			<output aria-label="Sheet">{sheet ?? "none"}</output>
			<output aria-label="Panel">{useTopBar() ? "bar" : "not a bar"}</output>
			<button type="button" onClick={lower}>
				Pin a Checkpoint
			</button>
			{rider && createPortal(<p>Forecast bar</p>, rider)}
		</>
	);
}

function layout(props: Partial<ComponentProps<typeof MapLayout>> = {}) {
	return (
		<MapLayout
			label="Plan"
			sheet={SHEET}
			panel={<input aria-label="Origin" />}
			map={<MapProbe />}
			{...props}
		/>
	);
}

function onPhone(phone: boolean, wide = false) {
	vi.stubGlobal(
		"matchMedia",
		vi.fn((query: string) => ({
			matches:
				(phone && query === "(max-width: 767px)") ||
				(wide && query === "(min-width: 64rem)"),
			addEventListener: () => {},
			removeEventListener: () => {},
		})),
	);
}

const resting = () => screen.getByRole("status", { name: "Sheet" });

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("on a phone", () => {
	beforeEach(() => onPhone(true));

	it("steps the sheet up from a peek and back with its handle, naming what it does next", async () => {
		const user = userEvent.setup();
		render(layout());
		expect(resting()).toHaveTextContent("peek");

		await user.click(
			screen.getByRole("button", { name: "Raise the panel halfway" }),
		);
		expect(resting()).toHaveTextContent("half");
		await user.click(
			screen.getByRole("button", { name: "Raise the panel fully" }),
		);
		expect(resting()).toHaveTextContent("full");
		await user.click(screen.getByRole("button", { name: "Lower the panel" }));
		expect(resting()).toHaveTextContent("peek");
	});

	it("raises and lowers it a step with the arrow keys on the handle, no further than full or a peek", async () => {
		const user = userEvent.setup();
		render(layout());
		screen.getByRole("button", { name: "Raise the panel halfway" }).focus();

		await user.keyboard("{ArrowDown}");
		expect(resting()).toHaveTextContent("peek");
		await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
		expect(resting()).toHaveTextContent("full");
		await user.keyboard("{ArrowDown}");
		expect(resting()).toHaveTextContent("half");
	});

	it("lowers to a peek when the map asks, as pinning a Checkpoint does", async () => {
		const user = userEvent.setup();
		render(layout());
		await user.click(
			screen.getByRole("button", { name: "Raise the panel halfway" }),
		);

		await user.click(screen.getByRole("button", { name: "Pin a Checkpoint" }));

		expect(resting()).toHaveTextContent("peek");
	});

	it("brings it to half height while asked to hold there, as for a Route's detail, then returns it where it was", async () => {
		const user = userEvent.setup();
		const view = render(layout());
		expect(resting()).toHaveTextContent("peek");

		view.rerender(layout({ holdAt: "half" }));
		expect(resting()).toHaveTextContent("half");
		// The driver can still raise it, and pinning lowers it meanwhile.
		await user.click(
			screen.getByRole("button", { name: "Raise the panel fully" }),
		);
		expect(resting()).toHaveTextContent("full");
		await user.click(screen.getByRole("button", { name: "Pin a Checkpoint" }));
		expect(resting()).toHaveTextContent("peek");

		view.rerender(layout());
		expect(resting()).toHaveTextContent("peek");
	});

	it("lowers it to half from full height for a held detail too, and back to full after", async () => {
		const user = userEvent.setup();
		const view = render(layout());
		await user.click(
			screen.getByRole("button", { name: "Raise the panel halfway" }),
		);
		await user.click(
			screen.getByRole("button", { name: "Raise the panel fully" }),
		);

		view.rerender(layout({ holdAt: "half" }));
		expect(resting()).toHaveTextContent("half");

		view.rerender(layout());
		expect(resting()).toHaveTextContent("full");
	});

	it("raises it to full height for a text field, which the keyboard would cover", async () => {
		const user = userEvent.setup();
		render(layout());

		await user.click(screen.getByRole("textbox", { name: "Origin" }));

		expect(resting()).toHaveTextContent("full");
	});

	it("stays put for a time field, which opens the phone's own clock instead of a keyboard", async () => {
		const user = userEvent.setup();
		render(layout({ panel: <input type="time" aria-label="Time" /> }));

		await user.click(screen.getByLabelText("Time"));

		expect(resting()).toHaveTextContent("peek");
	});

	it("is never dismissed by Escape", async () => {
		const user = userEvent.setup();
		render(layout());
		screen.getByRole("button", { name: "Raise the panel halfway" }).focus();

		await user.keyboard("{Escape}");

		expect(screen.getByRole("region", { name: "Plan" })).toBeVisible();
		expect(resting()).toHaveTextContent("peek");
	});

	it("carries what rides on it, such as the forecast bar, and sets it aside at full height", async () => {
		const user = userEvent.setup();
		render(layout());
		const sheet = screen.getByRole("region", { name: "Plan" });
		const bar = screen.getByText("Forecast bar");
		expect(sheet).toContainElement(bar);
		expect(bar.closest("[inert]")).toBeNull();

		await user.click(
			screen.getByRole("button", { name: "Raise the panel halfway" }),
		);
		await user.click(
			screen.getByRole("button", { name: "Raise the panel fully" }),
		);

		expect(bar.closest("[inert]")).not.toBeNull();
	});
});

describe("from tablets up", () => {
	beforeEach(() => onPhone(false));

	it("floats the panel as a column, with no handle and nothing riding on it", () => {
		render(layout());

		expect(screen.getByRole("region", { name: "Plan" })).toBeVisible();
		expect(screen.queryByRole("button", { name: /the panel/ })).toBeNull();
		expect(resting()).toHaveTextContent("none");
		expect(screen.queryByText("Forecast bar")).toBeNull();
	});

	it("keeps a header in place over the scrolling body, with a hairline under it once the body has scrolled", () => {
		render(layout({ header: <h1>Denver, CO to Salt Lake City, UT</h1> }));
		const header = screen.getByRole("heading", { level: 1 }).parentElement;
		const body = screen.getByRole("textbox", { name: "Origin" }).parentElement;
		if (!header || !body) throw new Error("not rendered");

		expect(body).toHaveAttribute("data-panel-scroll");
		expect(body.contains(header)).toBe(false);
		expect(header).not.toHaveAttribute("data-scrolled");

		body.scrollTop = 40;
		fireEvent.scroll(body);
		expect(header).toHaveAttribute("data-scrolled");

		body.scrollTop = 0;
		fireEvent.scroll(body);
		expect(header).not.toHaveAttribute("data-scrolled");
	});
});

describe("from 1024 px up", () => {
	const panel = () => screen.getByRole("status", { name: "Panel" });

	it("stands the panel as a bar along the top only for a page that asks for one", () => {
		onPhone(false, true);
		const { rerender } = render(layout({ wide: "bar" }));
		expect(panel()).toHaveTextContent(/^bar$/);
		expect(screen.getByRole("region", { name: "Plan" })).toBeVisible();

		rerender(layout());
		expect(panel()).toHaveTextContent("not a bar");
	});

	it("keeps a tablet's column and a phone's sheet for that page too", () => {
		onPhone(false);
		const view = render(layout({ wide: "bar" }));
		expect(panel()).toHaveTextContent("not a bar");
		view.unmount();

		onPhone(true);
		render(layout({ wide: "bar" }));
		expect(panel()).toHaveTextContent("not a bar");
		expect(resting()).toHaveTextContent("peek");
	});

	it("keeps the bar's height on the page while it stands, for what centres under it", () => {
		onPhone(false, true);
		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(56);
		const page = document.documentElement;
		const view = render(layout({ wide: "bar" }));
		expect(page.style.getPropertyValue("--top-bar-height")).toBe("56px");
		expect(page).toHaveAttribute("data-top-bar");

		view.unmount();
		expect(page.style.getPropertyValue("--top-bar-height")).toBe("");
		expect(page).not.toHaveAttribute("data-top-bar");
	});
});
