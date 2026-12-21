import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderPlan, WYOMING } from "@/test/render-plan";

vi.mock("@/components/ui/map", () => import("@/test/map-mock"));
vi.mock("@/devtools", () => ({ default: () => null }));

/** The one card over the map (the map mock renders MapPopup as this). */
const popup = () => screen.queryByTestId("map-popup");

async function openWyoming() {
	const app = await renderPlan(`/plan/${WYOMING.id}`);
	await screen.findByRole("heading", { level: 1 });
	return app;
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
		expect(card).toHaveTextContent("Mile 474 · from 4:00 PM MDT for 30 min");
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

describe("Checkpoint popups", () => {
	it("head the card with the Mile and Risk Level, then the ETA, the reason and the weather, with a Close button once pinned", async () => {
		const { user } = await openWyoming();
		await user.click(
			within(screen.getByRole("region", { name: "Routes" })).getByRole(
				"button",
				{ name: /via I-80 W/ },
			),
		);
		await user.click(screen.getByRole("button", { name: /^Mile 75, Severe,/ }));

		const card = popup() as HTMLElement;
		expect(
			within(card).getByRole("heading", { name: "Mile 75" }),
		).toBeVisible();
		expect(card).toHaveTextContent(
			/^Mile 75Severe.*ETA 9:13 AM MDTWind \d+ mph · load rule/,
		);
		expect(
			within(card).getByText("Gust", { exact: false }),
		).toBeInTheDocument();

		await user.hover(within(card).getByRole("button", { name: "Close" }));
		expect(await screen.findByText("Close")).toBeVisible();
		await user.click(within(card).getByRole("button", { name: "Close" }));
		expect(popup()).not.toBeInTheDocument();
	});
});
