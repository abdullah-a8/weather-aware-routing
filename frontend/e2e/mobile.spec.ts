import type { Page } from "@playwright/test";
import { boxOf, createScenarioPlan, expect, test } from "./fixtures";

/** A touch drag, as a finger makes it: Playwright's touchscreen only taps. */
async function touchDrag(
	page: Page,
	from: { x: number; y: number },
	to: { x: number; y: number },
	{ steps = 10, stepMs = 16 } = {},
) {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Input.dispatchTouchEvent", {
		type: "touchStart",
		touchPoints: [from],
	});
	for (let i = 1; i <= steps; i++) {
		await cdp.send("Input.dispatchTouchEvent", {
			type: "touchMove",
			touchPoints: [
				{
					x: from.x + ((to.x - from.x) * i) / steps,
					y: from.y + ((to.y - from.y) * i) / steps,
				},
			],
		});
		await page.waitForTimeout(stepMs);
	}
	await cdp.send("Input.dispatchTouchEvent", {
		type: "touchEnd",
		touchPoints: [],
	});
	await cdp.detach();
}

/** The sheet's handle, named for what a press does next. */
const handle = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const AT_PEEK = "Raise the panel halfway";
const AT_HALF = "Raise the panel fully";
const AT_FULL = "Lower the panel";

/** Where the sheet's top is now, in px from the top of the screen. */
async function sheetTop(page: Page): Promise<number> {
	const box = await page.getByRole("region", { name: "Plan" }).boundingBox();
	return Math.round(box?.y ?? Number.NaN);
}

/** Whether the sheet has stopped gliding: the same top over 100 ms. */
async function sheetSettled(page: Page): Promise<boolean> {
	const before = await sheetTop(page);
	await page.waitForTimeout(100);
	return before === (await sheetTop(page));
}

async function openScenarioPlan(
	page: Page,
	request: Parameters<typeof createScenarioPlan>[0],
) {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await page.goto(`/plan/${id}`);
	await expect(page.locator(".maplibregl-map")).toHaveAttribute(
		"data-routes-drawn",
		"dark",
	);
}

test("on a phone: replay a Scenario, open a Route's detail at half height, go back to the list and change the layer", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Recorded storms" }).click();
	await page.getByRole("button", { name: /High wind on I-80/ }).click();

	await expect(page).toHaveURL(/\/plan\/[\w-]+$/);
	const sheet = page.getByRole("region", { name: "Plan" });
	await expect(
		sheet.getByRole("heading", { level: 1, name: /Denver, CO/ }),
	).toBeVisible();
	await expect(sheet.getByRole("article")).toHaveCount(3);
	await expect(
		page.getByRole("region", { name: "Recommendation" }),
	).toContainText(/Avoids 75 mi of No Travel on I.80 W/);

	// A Plan arrives at a peek; the handle raises it to show every card.
	await handle(page, AT_PEEK).click();
	const i80 = sheet.getByRole("article", { name: /via I-80 W/ });
	await i80.getByRole("button", { name: /via I-80 W/ }).click();
	await expect(page).toHaveURL(/\?route=route-1$/);
	// The detail opens with the sheet at half, the map and the forecast bar
	// in view above it and still usable.
	await expect(
		sheet.getByRole("heading", { level: 2, name: "via I-80 W" }),
	).toBeVisible();
	await expect(handle(page, AT_HALF)).toBeVisible();
	const bar = page.getByRole("group", { name: "Forecast controls" });
	await expect(async () => {
		const b = await bar.boundingBox();
		const s = await sheet.boundingBox();
		if (!b || !s) throw new Error("not laid out");
		expect(b.y).toBeGreaterThanOrEqual(0);
		expect(b.y + b.height).toBeLessThanOrEqual(s.y);
	}).toPass();
	const hour = page.getByRole("slider", { name: "Forecast Hour" });
	await hour.focus();
	await page.keyboard.press("End");
	await expect(hour).not.toHaveAttribute("aria-valuenow", "0");
	await expect(
		sheet
			.getByRole("region", { name: "Checkpoint timeline for via I-80 W" })
			.getByRole("button", { name: /^Mile / }),
	).toHaveCount(23);

	// Raised to read the timeline, the sheet sets the bar aside.
	await handle(page, AT_HALF).click();
	await expect(handle(page, AT_FULL)).toBeVisible();
	await expect(page.locator("[inert] [data-forecast-bar]")).toHaveCount(1);

	// Back to the list, and the sheet back to half, where it was.
	await sheet.getByRole("button", { name: "All routes" }).click();
	await expect(handle(page, AT_HALF)).toBeVisible();

	// Under 420 px the layer choice is one compact menu beside the hour.
	const layer = page.getByRole("button", { name: "Heatmap layer: Risk" });
	await expect(layer).toBeEnabled();
	await layer.click();
	await page.getByRole("menuitemradio", { name: "Wind" }).click();
	await expect(
		page.getByRole("button", { name: "Heatmap layer: Wind" }),
	).toBeVisible();
	await expect(
		page.getByRole("region", { name: "Heatmap: Wind" }),
	).toBeVisible();
});

for (const [width, height] of [
	[390, 844],
	[360, 740],
]) {
	test.describe(`on a ${width} × ${height} phone`, () => {
		test.use({ viewport: { width, height } });

		test("the Departure Time calendar fits whole on screen with its time field, at the sheet's half and full height", async ({
			page,
		}) => {
			await page.goto("/");
			const departs = page.getByRole("combobox", { name: "Departure Time" });
			const popup = page.locator("[data-slot=popover-content]");
			const expectWhole = async () => {
				await expect(page.getByLabel("Time", { exact: true })).toBeVisible();
				await expect(async () => {
					const box = await popup.boundingBox();
					if (!box) throw new Error("not laid out");
					expect(box.x).toBeGreaterThanOrEqual(0);
					expect(box.x + box.width).toBeLessThanOrEqual(width);
					expect(box.y).toBeGreaterThanOrEqual(0);
					expect(box.y + box.height).toBeLessThanOrEqual(height);
				}).toPass();
				expect(
					await popup.evaluate((n) => n.scrollHeight <= n.clientHeight),
				).toBe(true);
			};

			await departs.click();
			await expectWhole();
			await page.getByLabel("Time", { exact: true }).fill("09:00");
			await page.keyboard.press("Escape");
			// By date: the Origin's zone isn't known before planning.
			await expect(departs).toHaveText(/^\w{3} \d{1,2} \w{3}, 9:00 AM$/);

			await handle(page, AT_HALF).click();
			await expect(handle(page, AT_FULL)).toBeVisible();
			await departs.click();
			await expectWhole();
		});
	});
}

test.describe("on a 390 × 844 phone", () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test("a Gross Weight over the limit is told in view, the Load to correct beside it", async ({
		page,
		request,
	}) => {
		await page.setViewportSize({ width: 360, height: 740 });
		const id = await createScenarioPlan(request, "wyoming-high-wind");
		await page.goto(`/?from=${id}`);
		const load = page.getByRole("textbox", { name: "Load Weight" });
		await expect(load).toHaveValue("45,000");
		await load.fill("50000");
		await page.getByRole("button", { name: "Plan routes" }).click();

		const error = page.getByText(/^85,000 lb gross is over/);
		await expect(error).toBeVisible();
		await expect(load).toBeFocused();
		// Nothing lies over either: a tap at its middle lands on it.
		await error.click({ trial: true });
		await load.click({ trial: true });
		await expect(page.getByText("Sampling interval")).toBeHidden();
	});

	test("the trip settings open whole on screen with the sheet at full height", async ({
		page,
	}) => {
		await page.goto("/");
		await handle(page, AT_HALF).click();
		await expect(handle(page, AT_FULL)).toBeVisible();

		await page.getByRole("button", { name: "Trip settings" }).click();

		const popup = page.locator("[data-slot=popover-content]");
		await expect(popup.getByText("Hours of service")).toBeVisible();
		const box = await popup.boundingBox();
		if (!box) throw new Error("not laid out");
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(390);
		expect(box.y).toBeGreaterThanOrEqual(0);
		expect(box.y + box.height).toBeLessThanOrEqual(844);
	});

	test("the sheet follows a drag between its snap points, a flick down resting it on a peek", async ({
		page,
		request,
	}) => {
		await openScenarioPlan(page, request);
		// The handle is renamed as the sheet starts gliding: wait for it to
		// rest before measuring it or starting the next gesture.
		await expect.poll(() => sheetTop(page)).toBe(844 - 252);
		const grip = await handle(page, AT_PEEK).boundingBox();
		if (!grip) throw new Error("not laid out");
		const x = grip.x + grip.width / 2;
		const y = grip.y + grip.height / 2;

		// A slow drag up from the peek to about half the screen.
		await touchDrag(page, { x, y }, { x, y: 420 }, { steps: 12, stepMs: 30 });
		await expect(handle(page, AT_HALF)).toBeVisible();
		// 52% of the screen, as Base UI rounds it.
		await expect.poll(() => sheetTop(page)).toBe(406);

		// A quick flick up on a card goes on to full height, the forecast bar
		// stepping aside.
		await touchDrag(page, { x, y: 500 }, { x, y: 180 }, { steps: 5 });
		await expect(handle(page, AT_FULL)).toBeVisible();
		// 90% of the screen, as Base UI rounds it.
		await expect.poll(() => sheetTop(page)).toBe(85);
		await expect(page.locator("[inert] [data-forecast-bar]")).toHaveCount(1);
		// So do the map's controls, which the sheet would cut across.
		const theme = page.getByRole("button", { name: /^Switch to \w+ theme$/ });
		await expect(theme).toBeHidden();
		await expect.poll(() => sheetSettled(page)).toBe(true);

		// A quick flick down never dismisses it: it rests on a peek.
		await touchDrag(page, { x, y: 200 }, { x, y: 830 }, { steps: 5 });
		await expect(handle(page, AT_PEEK)).toBeVisible();
		await expect.poll(() => sheetTop(page)).toBe(844 - 252);
		await expect(theme).toBeVisible();
	});

	test("with the sheet at half, the map still pans and its Route labels still open a Route", async ({
		page,
		request,
	}) => {
		await openScenarioPlan(page, request);
		await handle(page, AT_PEEK).click();
		await expect(handle(page, AT_HALF)).toBeVisible();
		const label = page.getByRole("button", {
			name: "via I-70 W, recommended: select this Route",
		});
		const bar = page.getByRole("group", { name: "Forecast controls" });
		// The camera glides to frame the Routes above the bar on the sheet.
		await expect(async () => {
			const box = await label.boundingBox();
			const top = (await bar.boundingBox())?.y ?? 0;
			expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan(top);
		}).toPass();
		await page.waitForTimeout(400);
		const before = await label.boundingBox();
		if (!before) throw new Error("not laid out");

		// Pan right and a little up, the label staying in the map left free.
		await touchDrag(page, { x: 40, y: 140 }, { x: 100, y: 110 });
		await expect(async () => {
			const after = await label.boundingBox();
			expect(Math.round((after?.x ?? 0) - before.x)).toBeGreaterThan(40);
		}).toPass();

		await label.tap();
		await expect(
			page.getByRole("button", { name: "All routes" }),
		).toBeVisible();
		await expect(handle(page, AT_HALF)).toBeVisible();
	});

	test("a Checkpoint pinned from a Route's detail lowers the sheet to a peek and shows its whole popup clear of the forecast controls", async ({
		page,
		request,
	}) => {
		await openScenarioPlan(page, request);
		await page
			.getByRole("article", { name: /via I-70 W/ })
			.getByRole("button", { name: /via I-70 W/ })
			.click();
		// The detail opens at half; the driver raises it to read the timeline.
		await expect(handle(page, AT_HALF)).toBeVisible();
		await handle(page, AT_HALF).click();
		await expect(handle(page, AT_FULL)).toBeVisible();
		await page
			.getByRole("region", { name: "Checkpoint timeline for via I-70 W" })
			.getByRole("button", { name: /^Mile 25, / })
			.click();

		await expect(handle(page, AT_PEEK)).toBeVisible();
		const popup = page.locator(".maplibregl-popup-content");
		await expect(popup).toContainText("ETA 8:39 AM MDT");
		const controls = page.getByRole("group", { name: "Forecast controls" });
		const sheet = page.getByRole("region", { name: "Plan" });
		// The popup glides into place with the map: wait for it to settle.
		await expect(async () => {
			const p = await popup.boundingBox();
			const c = await controls.boundingBox();
			const s = await sheet.boundingBox();
			const map = await page.locator(".maplibregl-map").boundingBox();
			if (!p || !c || !s || !map) throw new Error("not laid out yet");
			expect(p.y).toBeGreaterThanOrEqual(map.y);
			expect(p.y + p.height).toBeLessThanOrEqual(c.y);
			expect(c.y + c.height).toBeLessThanOrEqual(s.y);
		}).toPass({ timeout: 5_000 });
	});

	test("on a 360 px phone with the sheet at half, no Route's label runs under the map's buttons", async ({
		page,
		request,
	}) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await openScenarioPlan(page, request);
		await handle(page, AT_PEEK).click();
		await expect(handle(page, AT_HALF)).toBeVisible();

		await expect(async () => {
			const credits = await boxOf(
				page.getByRole("button", { name: "Map credits" }),
			);
			const labels = page.getByRole("button", { name: /: select this Route$/ });
			await expect(labels).toHaveCount(3);
			for (const label of await labels.all()) {
				const box = await boxOf(label);
				expect(box.right <= credits.x || box.y >= credits.bottom).toBe(true);
			}
		}).toPass();
	});

	test("a Checkpoint pinned far down the timeline lowers the sheet to its top, the way back in view, and shows its row again at full height", async ({
		page,
		request,
	}) => {
		await openScenarioPlan(page, request);
		await handle(page, AT_PEEK).click();
		const sheet = page.getByRole("region", { name: "Plan" });
		await sheet
			.getByRole("article", { name: /via I-80 W/ })
			.getByRole("button", { name: /via I-80 W/ })
			.click();
		await handle(page, AT_HALF).click();
		const row = sheet.getByRole("button", { name: /^Mile 325, / });
		await row.click();

		await expect(handle(page, AT_PEEK)).toBeVisible();
		await expect(page.locator(".maplibregl-popup-content")).toBeVisible();
		await expect.poll(() => sheetSettled(page)).toBe(true);
		await expect(
			sheet.getByRole("heading", { level: 1, name: /Denver, CO/ }),
		).toBeInViewport();
		await expect(
			sheet.getByRole("button", { name: "All routes" }),
		).toBeInViewport();

		await handle(page, AT_PEEK).click();
		await handle(page, AT_HALF).click();
		await expect(handle(page, AT_FULL)).toBeVisible();
		await expect(row).toBeInViewport({ ratio: 1 });
	});

	test("tabbing to a card the sheet hides raises it fully instead of scrolling the page", async ({
		page,
		request,
	}) => {
		await openScenarioPlan(page, request);
		const sheet = page.getByRole("region", { name: "Plan" });
		const second = sheet
			.getByRole("article", { name: /via US-40 W/ })
			.getByRole("button", { name: /via US-40 W/ });
		await sheet
			.getByRole("article", { name: /via I-70 W/ })
			.getByRole("button", { name: /via I-70 W/ })
			.focus();
		for (let i = 0; i < 6; i++) {
			if (await second.evaluate((node) => node === document.activeElement))
				break;
			await page.keyboard.press("Tab");
		}

		await expect(second).toBeFocused();
		await expect(handle(page, AT_FULL)).toBeVisible();
		expect(await page.locator("main").evaluate((main) => main.scrollTop)).toBe(
			0,
		);
		await expect(second).toBeInViewport();
	});

	test("with the sheet at half, the map's controls stay clear of the forecast bar and of toasts", async ({
		page,
		request,
	}) => {
		await openScenarioPlan(page, request);
		await handle(page, AT_PEEK).click();
		await expect(handle(page, AT_HALF)).toBeVisible();
		const credits = page.getByRole("button", { name: "Map credits" });
		const bar = page.getByRole("group", { name: "Forecast controls" });
		// The bar rides on the sheet as it glides up.
		await expect(async () => {
			const b = await bar.boundingBox();
			const button = await credits.boundingBox();
			if (!b || !button) throw new Error("not laid out");
			expect(button.y + button.height).toBeLessThanOrEqual(b.y);
		}).toPass();
		const button = await credits.boundingBox();
		if (!button) throw new Error("not laid out");

		await credits.click();
		await expect(
			page
				.getByRole("dialog", { name: "Map credits" })
				.getByRole("link", { name: "OpenFreeMap" }),
		).toBeVisible();
		await page.keyboard.press("Escape");

		// A toast (copied, or not where the clipboard is blocked) leaves the
		// control stack uncovered.
		await page.getByRole("button", { name: "More" }).click();
		await page.getByRole("menuitem", { name: "Copy link" }).click();
		const toast = await page.locator("[data-sonner-toast]").boundingBox();
		if (!toast) throw new Error("no toast");
		expect(toast.x + toast.width).toBeLessThanOrEqual(button.x);
	});
});

test.describe("the planner's map on a phone", () => {
	type Spot = { label: string; lat: number; lng: number };
	const DENVER = { label: "Denver, CO", lat: 39.7392, lng: -104.9903 };
	const SALT_LAKE = {
		label: "Salt Lake City, UT",
		lat: 40.7608,
		lng: -111.891,
	};

	/** Chooses both places by typing, which raises the sheet to full height. */
	async function choose(page: Page, from: Spot, to: Spot) {
		await page.route("**/api/places/suggest**", (route) => {
			const q = new URL(route.request().url()).searchParams.get("q") ?? "";
			const suggestions = [from, to]
				.filter((place) => place.label.startsWith(q))
				.map((place) => ({ id: place.label, ...place }));
			return route.fulfill({ json: { suggestions } });
		});
		await page.goto("/");
		for (const [field, place] of [
			["Origin", from],
			["Destination", to],
		] as const) {
			await page
				.getByRole("combobox", { name: field })
				.fill(place.label.slice(0, 6));
			await page.getByRole("option").click();
		}
	}

	const labels = (page: Page) =>
		page.locator(".maplibregl-map .maplibregl-marker");

	/** Both places' boxes once they have stood still for 400 ms. */
	async function restingLabels(page: Page) {
		const boxes = () =>
			Promise.all(
				[0, 1].map((n) => boxOf(labels(page).nth(n).getByText(/, /))),
			);
		let resting = await boxes();
		await expect(async () => {
			const before = resting;
			await page.waitForTimeout(400);
			resting = await boxes();
			expect(resting).toEqual(before);
		}).toPass();
		return resting;
	}

	/**
	 * Both places' labels stand whole in the map left above the sheet, and
	 * `apart` px from one another: framed, not specks in a wider view.
	 */
	async function expectFramed(page: Page, apart: number) {
		const [a, b] = await restingLabels(page);
		const sheet = await boxOf(page.getByRole("region", { name: "Trip" }));
		for (const box of [a, b]) {
			expect(box.y).toBeGreaterThanOrEqual(0);
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.right).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
			expect(box.bottom).toBeLessThanOrEqual(sheet.y);
		}
		const middle = (box: typeof a) => box.x + box.width / 2;
		expect(Math.hypot(middle(a) - middle(b), a.y - b.y)).toBeGreaterThanOrEqual(
			apart,
		);
	}

	for (const [width, height] of [
		[360, 740],
		[390, 844],
	]) {
		test(`frames both places chosen in the raised sheet once it comes down, at ${width} × ${height}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height });
			await choose(page, DENVER, SALT_LAKE);

			// Typing raised it to full height, with next to no map in view.
			await handle(page, AT_FULL).click();
			await expect(handle(page, AT_PEEK)).toBeVisible();
			await expectFramed(page, 150);

			await handle(page, AT_PEEK).click();
			await expect(handle(page, AT_HALF)).toBeVisible();
			await expectFramed(page, 150);
		});
	}

	test("frames a trip from north to south again when the sheet comes up over it", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await choose(page, DENVER, {
			label: "El Paso, TX",
			lat: 31.7619,
			lng: -106.485,
		});
		await handle(page, AT_FULL).click();
		await expectFramed(page, 300);

		await handle(page, AT_PEEK).click();
		await expect(handle(page, AT_HALF)).toBeVisible();
		await expectFramed(page, 200);
	});

	test("frames a trip from coast to coast between long addresses", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await choose(
			page,
			{
				label: "1600 Amphitheatre Parkway, Mountain View, CA",
				lat: 37.4224,
				lng: -122.0842,
			},
			{ label: "350 5th Ave, New York, NY", lat: 40.7484, lng: -73.9857 },
		);
		await handle(page, AT_FULL).click();
		await expectFramed(page, 150);

		await handle(page, AT_PEEK).click();
		await expect(handle(page, AT_HALF)).toBeVisible();
		await expectFramed(page, 150);
	});

	test("frames places chosen on a phone held sideways, too short to show them, once it is turned upright", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 740, height: 360 });
		await choose(page, DENVER, SALT_LAKE);
		// One step down, to half: 48 px of map is still too little.
		await handle(page, AT_FULL).press("ArrowDown");
		await expect(handle(page, AT_HALF)).toBeVisible();

		await page.setViewportSize({ width: 360, height: 740 });

		await expectFramed(page, 150);
	});
});
