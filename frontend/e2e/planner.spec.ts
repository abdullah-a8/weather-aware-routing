import type { Page } from "@playwright/test";
import { boxOf, createScenarioPlan, expect, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
	await page.goto("/");
	// Named for screen readers; the card shows no title.
	await expect(
		page.getByRole("heading", { level: 1, name: "Plan a trip" }),
	).toBeAttached();
});

test("explains every missing field instead of planning", async ({ page }) => {
	await page.getByRole("button", { name: "Plan routes" }).click();

	await expect(page.getByText("Pick a start from the list")).toBeVisible();
	await expect(
		page.getByText("Pick a destination from the list"),
	).toBeVisible();
	await expect(page.getByText("Enter the load")).toBeVisible();
	await expect(page).toHaveURL(/\/$/);
});

test("refuses a Gross Weight over 80,000 lb", async ({ page, request }) => {
	// The Trip of an earlier Plan (no place search runs without a HERE key).
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await page.goto(`/?from=${id}`);
	await expect(page.getByRole("combobox", { name: "Origin" })).toHaveValue(
		"Denver, CO",
	);
	const load = page.getByRole("textbox", { name: "Load Weight" });
	await expect(load).toHaveValue("45,000");
	await load.fill("50000");
	await page.getByRole("button", { name: "Plan routes" }).click();

	await expect(load).toHaveAttribute("aria-invalid", "true");
	await expect(load).toHaveAccessibleDescription(
		/85,000 lb gross is over the 80,000 lb limit\. Lower the load or the tare\./,
	);
	await expect(load).toBeFocused();
	await expect(
		page.getByRole("textbox", { name: "Tare weight" }),
	).toBeVisible();
	// It is about two weights, so it runs on under the Departure Time too.
	const error = await boxOf(page.getByText(/^85,000 lb gross is over/));
	const departs = await boxOf(
		page.getByRole("combobox", { name: "Departure Time" }),
	);
	expect(error.x).toBe(departs.x);
	expect(error.y).toBeGreaterThanOrEqual(departs.bottom);
	await expect(page).toHaveURL(/\/\?from=/);
});

test.describe("the trip card on a 768 × 1024 tablet", () => {
	test.use({ viewport: { width: 768, height: 1024 } });

	test("stands at the map's top-left corner, its settings opening beside it", async ({
		page,
	}) => {
		const card = await boxOf(page.getByRole("region", { name: "Trip" }));
		expect([card.x, card.y, card.width]).toEqual([12, 12, 352]);
		const settings = page.getByRole("button", { name: "Trip settings" });
		const from = await boxOf(page.getByRole("combobox", { name: "Origin" }));
		expect((await boxOf(settings)).bottom).toBeLessThan(from.y);

		await settings.click();
		await expect(async () => {
			const popup = await boxOf(page.locator("[data-slot=popover-content]"));
			expect(Math.round(popup.x)).toBe(card.right + 12);
			expect(Math.round(popup.y)).toBe(card.y);
		}).toPass();
	});

	test("holds From and To as one group as wide as the row and the button under it, their errors below it", async ({
		page,
	}) => {
		const from = page.getByRole("combobox", { name: "Origin" });
		const to = page.getByRole("combobox", { name: "Destination" });
		await page.getByRole("button", { name: "Plan routes" }).click();

		const group = await boxOf(page.getByRole("group", { name: "Places" }));
		const [a, b] = [await boxOf(from), await boxOf(to)];
		const load = await boxOf(
			page.getByRole("textbox", { name: "Load Weight" }),
		);
		const plan = await boxOf(page.getByRole("button", { name: "Plan routes" }));
		expect([group.right, plan.right]).toEqual([load.right, load.right]);
		expect(group.x).toBe(plan.x);
		// One surface: a hairline apart.
		expect([a.height, b.height, b.y - a.bottom]).toEqual([40, 40, 1]);
		const swap = await boxOf(
			page.getByRole("button", { name: "Swap Origin and Destination" }),
		);
		expect(swap.y + swap.height / 2).toBeCloseTo(a.bottom + 0.5, 0);
		expect(swap.right).toBeLessThan(group.right);
		for (const message of [
			"Pick a start from the list",
			"Pick a destination from the list",
		])
			expect((await boxOf(page.getByText(message))).y).toBeGreaterThanOrEqual(
				group.bottom,
			);
	});

	test("shows the Load's error under the Load alone, beside the Departure Time", async ({
		page,
	}) => {
		const departs = page.getByRole("combobox", { name: "Departure Time" });
		const load = page.getByRole("textbox", { name: "Load Weight" });
		await page.getByRole("button", { name: "Plan routes" }).click();

		const column = await boxOf(load);
		const error = await boxOf(page.getByText("Enter the load"));
		expect(error.y).toBeGreaterThanOrEqual(column.bottom);
		expect(error.x).toBeGreaterThanOrEqual(column.x);
		expect(error.right).toBeLessThanOrEqual(column.right + 1);
		expect(column.y).toBe((await boxOf(departs)).y);
	});
});

test.describe("in the Origin's zone", () => {
	// The Plan's Trip knows its Origin is in America/Denver, so the picker
	// names days as they are there; a browser in the same zone makes the
	// form's own tomorrow the Origin's.
	test.use({ timezoneId: "America/Denver" });

	test("an earlier Plan's Trip departs tomorrow at 8:00 AM, named as at its Origin, changed from the keyboard on a calendar with the time under it, level with the Load", async ({
		page,
		request,
	}) => {
		const id = await createScenarioPlan(request, "wyoming-high-wind");
		await page.goto(`/?from=${id}`);
		const departs = page.getByRole("combobox", { name: "Departure Time" });
		await expect(departs).toHaveText("Tomorrow, 8:00 AM");
		const load = page.getByRole("textbox", { name: "Load Weight" });
		const [a, b] = [await departs.boundingBox(), await load.boundingBox()];
		expect(a?.y).toBe(b?.y);
		expect(a?.height).toBe(40);
		expect(b?.height).toBe(40);

		await departs.focus();
		await page.keyboard.press("ArrowDown");
		const calendar = page.getByRole("grid");
		const chosen = calendar.getByRole("gridcell", { selected: true });
		await expect(chosen.getByRole("button")).toBeFocused();
		// The day after tomorrow, then a time typed as in any time field.
		await page.keyboard.press("ArrowRight");
		await page.keyboard.press("Enter");
		await page.keyboard.press("Tab");
		await expect(page.getByLabel("Time", { exact: true })).toBeFocused();
		await page.keyboard.type("0817AM");
		await page.keyboard.press("Enter");

		await expect(departs).toHaveText(/^\w{3} \d{1,2} \w{3}, 8:17 AM$/);
		await expect(departs).toBeFocused();
		await expect(calendar).toBeHidden();
	});

	test("a time half cleared stays as the driver left it, and the last whole one stands", async ({
		page,
	}) => {
		const departs = page.getByRole("combobox", { name: "Departure Time" });
		await departs.click();
		const time = page.getByLabel("Time", { exact: true });
		await expect(time).toHaveValue("08:00");
		await time.focus();
		// The hour alone is cleared: the browser's field then has no value.
		await page.keyboard.press("Backspace");

		await expect(time).toHaveValue("");
		await expect(page.getByText("Enter a time")).toBeVisible();
		await expect(departs).toHaveText(/, 8:00 AM$/);
		// The minutes and AM were left alone, so the hour completes it.
		await page.keyboard.type("11");
		await expect(time).toHaveValue("11:00");
		await expect(departs).toHaveText(/, 11:00 AM$/);
		await expect(page.getByText("Enter a time")).toBeHidden();
	});
});

for (const [width, height] of [
	[360, 740],
	[375, 812],
	[768, 1024],
	[1000, 700],
	[1024, 768],
]) {
	test(`reads the longest Departure Time whole on a ${width} px screen`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height });
		// Tomorrow is Wed 30 Dec, by its date: the Origin's zone is unknown.
		await page.clock.setFixedTime(new Date("2026-12-29T12:00:00"));
		await page.goto("/");
		const departs = page.getByRole("combobox", { name: "Departure Time" });
		await departs.click();
		await page.getByLabel("Time", { exact: true }).fill("10:30");
		await page.keyboard.press("Enter");

		const label = departs.getByText("Wed 30 Dec, 10:30 AM");
		await expect(label).toBeVisible();
		expect(
			await label.evaluate((node) => node.clientWidth - node.scrollWidth),
		).toBeGreaterThanOrEqual(0);
	});
}

test("shows all six digits of an overweight Load on a narrow phone", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto("/");
	const load = page.getByRole("textbox", { name: "Load Weight" });
	await load.fill("123456");
	await expect(load).toHaveValue("123,456");
	expect(await load.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test("falls back from a blocked basemap as soon as its style fails, not after the 8 s timeout", async ({
	page,
}) => {
	// OpenFreeMap is blocked like every host but the app (fixtures).
	await page.goto("/");
	await expect(page.locator(".maplibregl-map")).toHaveAttribute(
		"data-basemap",
		"fallback",
		{ timeout: 2_000 },
	);
});

// The trip card, and the top bar it turns into.
for (const [width, height] of [
	[1000, 900],
	[1440, 900],
]) {
	test.describe(`on a ${width} × ${height} screen`, () => {
		test.use({ viewport: { width, height } });

		test("the map is drawn under every part of the screen the trip panel leaves", async ({
			page,
		}) => {
			// Paint the map's own box magenta: any magenta on screen is a gap in
			// the map canvas. Headless Chrome at 1x (software GL) culled the canvas
			// under the card's sticky footer mirrored top to bottom, a blank band
			// below it.
			await page.addStyleTag({
				content: ".maplibregl-map { background: #f0f !important; }",
			});
			await expect(page.locator(".maplibregl-map")).toHaveAttribute(
				"data-basemap",
			);

			await expect.poll(() => magentaPixels(page)).toBe(0);
		});
	});
}

/** How many pixels of a screenshot are pure magenta. */
async function magentaPixels(page: Page): Promise<number> {
	const png = (await page.screenshot()).toString("base64");
	return page.evaluate(async (png) => {
		const image = new Image();
		image.src = `data:image/png;base64,${png}`;
		await image.decode();
		const canvas = new OffscreenCanvas(image.width, image.height);
		const context = canvas.getContext("2d");
		if (!context) throw new Error("No 2D context");
		context.drawImage(image, 0, 0);
		const { data } = context.getImageData(0, 0, image.width, image.height);
		let count = 0;
		for (let i = 0; i < data.length; i += 4) {
			if (data[i] > 240 && data[i + 1] < 16 && data[i + 2] > 240) count++;
		}
		return count;
	}, png);
}

test.describe("on a light system", () => {
	test.use({ colorScheme: "light" });

	test("the theme follows the system until the driver picks one, and the pick survives a reload", async ({
		page,
	}) => {
		const html = page.locator("html");
		await expect(html).toHaveClass(/\blight\b/);
		await page.emulateMedia({ colorScheme: "dark" });
		await expect(html).toHaveClass(/\bdark\b/);
		await page.emulateMedia({ colorScheme: "light" });
		await expect(html).toHaveClass(/\blight\b/);

		await page.getByRole("button", { name: "Switch to dark theme" }).click();
		await expect(html).toHaveClass(/\bdark\b/);
		// Picked: the system no longer decides.
		await page.emulateMedia({ colorScheme: "light" });
		await page.reload();

		await expect(html).toHaveClass(/\bdark\b/);
		await expect(
			page.getByRole("button", { name: "Switch to light theme" }),
		).toBeVisible();
	});
});
