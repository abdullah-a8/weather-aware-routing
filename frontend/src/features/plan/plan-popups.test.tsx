import { act, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FRANCINE, renderPlan, WYOMING } from "@/test/render-plan";

vi.mock("@/components/ui/map", () => import("@/test/map-mock"));
vi.mock("@/devtools", () => ({ default: () => null }));

/** The one card over the map (the map mock renders MapPopup as this). */
const popup = () => screen.queryByTestId("map-popup");

async function openWyoming() {
	const app = await renderPlan(`/plan/${WYOMING.id}`);
	await screen.findByRole("heading", { level: 1 });
	return app;
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

/** Opens I-70 W's detail, where its Checkpoint timeline is. */
async function openI70(user: Awaited<ReturnType<typeof openWyoming>>["user"]) {
	await user.click(
		within(screen.getByRole("region", { name: "Routes" })).getByRole("button", {
			name: /via I-70 W/,
		}),
	);
}

/** Close on the pinned card, focused as MapLibre does when it opens. */
function focusCardClose() {
	const close = within(popup() as HTMLElement).getByRole("button", {
		name: "Close",
	});
	close.focus();
	return close;
}

/**
 * Escape from Close on the card: the first closes Close's own tooltip, the
 * next the card.
 */
async function escapeFromClose(user: {
	keyboard: (keys: string) => Promise<void>;
}) {
	await screen.findByText("Close", { selector: "[data-slot=tooltip-content]" });
	await user.keyboard("{Escape}");
	await user.keyboard("{Escape}");
}

/** The recommended I-70's 30-minute break, on the map. */
const restStop = () =>
	screen.getByRole("button", { name: "30-minute break, Mile 474" });

describe("Rest Stop popups", () => {
	it("previews a Rest Stop's card on hover, with what, where, when and how long", async () => {
		const { user } = await openWyoming();

		await user.hover(restStop());

		const card = popup();
		expect(card).toHaveTextContent("30-minute break");
		expect(card).toHaveTextContent(
			/^30-minute breakMile 474From 4:00 PM MDT for 30 min$/,
		);
		// A preview has nothing to close.
		expect(
			within(card as HTMLElement).queryByRole("button", { name: "Close" }),
		).not.toBeInTheDocument();

		await user.unhover(restStop());
		expect(popup()).not.toBeInTheDocument();
	});

	it("pins it on click, and closes it on a second click, on Escape or from Close", async () => {
		const { user } = await openWyoming();

		await user.click(restStop());
		expect(restStop()).toHaveAttribute("aria-pressed", "true");
		await user.unhover(restStop());
		expect(popup()).toHaveTextContent("30-minute break");

		await user.click(restStop());
		expect(restStop()).toHaveAttribute("aria-pressed", "false");
		await user.unhover(restStop());
		expect(popup()).not.toBeInTheDocument();

		await user.click(restStop());
		await user.keyboard("{Escape}");
		await user.unhover(restStop());
		expect(popup()).not.toBeInTheDocument();

		await user.click(restStop());
		await user.click(
			within(popup() as HTMLElement).getByRole("button", { name: "Close" }),
		);
		await user.unhover(restStop());
		expect(popup()).not.toBeInTheDocument();
	});

	it("closes on a second click or Escape with the pointer still over the Rest Stop, until it is hovered again", async () => {
		const { user } = await openWyoming();

		await user.click(restStop());
		await user.click(restStop());
		expect(popup()).not.toBeInTheDocument();

		await user.click(restStop());
		await user.keyboard("{Escape}");
		expect(popup()).not.toBeInTheDocument();

		await user.unhover(restStop());
		await user.hover(restStop());
		expect(popup()).toHaveTextContent("30-minute break");
	});

	it("keeps one card at a time: pinning a Rest Stop closes a pinned Checkpoint", async () => {
		const { user } = await openWyoming();
		await user.click(
			within(screen.getByRole("region", { name: "Routes" })).getByRole(
				"button",
				{ name: /via I-70 W/ },
			),
		);
		const row = screen.getByRole("button", { name: /^Mile 25, Moderate,/ });
		await user.click(row);
		expect(popup()).toHaveTextContent("ETA 8:39 AM MDT");

		await user.click(restStop());

		expect(screen.getAllByTestId("map-popup")).toHaveLength(1);
		expect(popup()).toHaveTextContent("30-minute break");
		expect(row).toHaveAttribute("aria-pressed", "false");
	});
});

describe("A Rest Stop's timeline row", () => {
	/** The 30-minute break in I-70 W's timeline. */
	const restRow = () =>
		screen.getByRole("button", {
			name: "30-minute break, Mile 474, from 4:00 PM MDT for 30 min",
		});

	it("reads as the stop and how long, its start left to the time column", async () => {
		const { user } = await openWyoming();
		await openI70(user);

		expect(restRow().closest("li")).toHaveTextContent(
			/^4:00 PM30-minute breakMile 474 · 30 min$/,
		);
	});

	it("previews the stop's card on hover or focus, like its marker", async () => {
		const { user } = await openWyoming();
		await openI70(user);

		await user.hover(restRow());
		expect(popup()).toHaveTextContent("From 4:00 PM MDT for 30 min");
		await user.unhover(restRow());
		expect(popup()).not.toBeInTheDocument();

		act(() => restRow().focus());
		expect(popup()).toHaveTextContent("30-minute break");
		act(() => restRow().blur());
		expect(popup()).not.toBeInTheDocument();
	});

	it("pins the card on click, pressing the row and the marker, and closes it on a second click", async () => {
		const { user } = await openWyoming();
		await openI70(user);

		await user.click(restRow());
		await user.unhover(restRow());
		expect(restRow()).toHaveAttribute("aria-pressed", "true");
		expect(restStop()).toHaveAttribute("aria-pressed", "true");
		expect(popup()).toHaveTextContent("30-minute break");

		await user.click(restRow());
		expect(restRow()).toHaveAttribute("aria-pressed", "false");
		await user.unhover(restRow());
		expect(popup()).not.toBeInTheDocument();
	});

	it("gets focus back when Escape closes the card it pinned", async () => {
		const { user } = await openWyoming();
		await openI70(user);

		await user.click(restRow());
		focusCardClose();
		await escapeFromClose(user);

		expect(popup()).not.toBeInTheDocument();
		expect(restRow()).toHaveFocus();
	});
});

describe("Checkpoint popups", () => {
	it("head the card with the Mile, Risk Level and Close in one row, then the ETA, the reason and the other readings by name", async () => {
		const { user } = await openWyoming();
		await user.click(
			within(screen.getByRole("region", { name: "Routes" })).getByRole(
				"button",
				{ name: /via I-80 W/ },
			),
		);
		await user.click(screen.getByRole("button", { name: /^Mile 75, Severe,/ }));

		const card = popup() as HTMLElement;
		const heading = within(card).getByRole("heading", { name: "Mile 75" });
		const close = within(card).getByRole("button", { name: "Close" });
		expect(heading.parentElement).toContainElement(close);
		// The wind is the reason; no rain or snow fell, so neither is listed.
		expect(card).toHaveTextContent(
			/^Mile 75SevereETA 9:13 AM MDTWind 40 mph · load ruleGust 67 mphTemp 53°F$/,
		);

		await user.hover(close);
		expect(await screen.findByText("Close")).toBeVisible();
		await user.click(close);
		expect(popup()).not.toBeInTheDocument();
	});

	it("lists the wind among the readings, and the rain only while it falls, where rain is the reason", async () => {
		const { user } = await renderPlan(`/plan/${FRANCINE.id}`);
		await screen.findByRole("heading", { level: 1 });
		await user.click(
			within(screen.getByRole("region", { name: "Routes" })).getByRole(
				"button",
				{ name: /via I-10 E/ },
			),
		);
		await user.click(screen.getByRole("button", { name: /^Mile 25, Severe,/ }));

		expect(popup()).toHaveTextContent(
			/^Mile 25SevereETA 7:26 AM CDTRain 0.72 in\/hrWind 7 mphGust 18 mphTemp 75°F$/,
		);
	});
});

describe("Closing a pinned card", () => {
	it("returns focus to the timeline row that pinned it, from Escape or Close", async () => {
		const { user } = await openWyoming();
		await openI70(user);
		const row = screen.getByRole("button", { name: /^Mile 25, Moderate,/ });

		await user.click(row);
		focusCardClose();
		await escapeFromClose(user);
		expect(popup()).not.toBeInTheDocument();
		expect(row).toHaveFocus();

		await user.click(row);
		await user.click(focusCardClose());
		expect(popup()).not.toBeInTheDocument();
		expect(row).toHaveFocus();
	});

	it("returns focus to the Rest Stop that pinned it, without previewing its card again", async () => {
		const { user } = await openWyoming();

		await user.click(restStop());
		focusCardClose();
		await escapeFromClose(user);

		expect(restStop()).toHaveFocus();
		expect(popup()).not.toBeInTheDocument();
	});

	it("on a phone, focuses the sheet's handle when the row that pinned it is below the lowered sheet", async () => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn((query: string) => ({
				matches: query === "(max-width: 767px)",
				addEventListener: () => {},
				removeEventListener: () => {},
			})),
		);
		const { user } = await openWyoming();
		await openI70(user);
		const row = screen.getByRole("button", { name: /^Mile 25, Moderate,/ });
		// The lowered sheet leaves the row off the bottom of the screen.
		vi.spyOn(row, "getBoundingClientRect").mockReturnValue(
			DOMRect.fromRect({ x: 16, y: 900, width: 300, height: 40 }),
		);

		await user.click(row);
		focusCardClose();
		await escapeFromClose(user);

		// The handle, named for its next step (the map mock doesn't lower it).
		expect(
			screen.getByRole("button", { name: /^(Raise|Lower) the panel/ }),
		).toHaveFocus();
	});
});
