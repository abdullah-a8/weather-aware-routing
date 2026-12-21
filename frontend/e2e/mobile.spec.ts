import { createScenarioPlan, expect, test } from "./fixtures";

test("on a phone: replay a Scenario, pick a Route, lower the sheet and change the layer", async ({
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

	const i80 = sheet.getByRole("article", { name: /via I-80 W/ });
	await i80.getByRole("button", { name: /via I-80 W/ }).click();
	await expect(page).toHaveURL(/\?route=route-1$/);
	await expect(
		sheet
			.getByRole("region", { name: "Checkpoint timeline for via I-80 W" })
			.getByRole("button", { name: /^Mile / }),
	).toHaveCount(23);

	await page.getByRole("button", { name: "Lower the panel" }).click();
	await expect(
		page.getByRole("button", { name: "Raise the panel" }),
	).toHaveAttribute("aria-expanded", "false");

	// The same segmented layer choice as on wider screens.
	const wind = page
		.getByRole("group", { name: "Heatmap layer" })
		.getByRole("button", { name: "Wind" });
	await expect(wind).toBeEnabled();
	await wind.click();
	await expect(wind).toHaveAttribute("aria-pressed", "true");
});

test.describe("on a 390 × 844 phone", () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test("the Departure Time popover fits above the sheet, only its lists scrolling", async ({
		page,
	}) => {
		await page.goto("/");
		await page.getByRole("combobox", { name: "Departure Time" }).click();

		const popup = page.locator("[data-slot=popover-content]");
		await expect(page.getByRole("listbox", { name: "Time" })).toBeVisible();
		const box = await popup.boundingBox();
		expect(box?.x).toBeGreaterThanOrEqual(0);
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
		expect(box?.y).toBeGreaterThanOrEqual(0);
		expect(
			await popup.evaluate((node) => node.scrollHeight <= node.clientHeight),
		).toBe(true);

		await page
			.getByRole("listbox", { name: "Time" })
			.getByRole("option", { name: "9:00 AM" })
			.click();
		await expect(
			page.getByRole("combobox", { name: "Departure Time" }),
		).toHaveText("Tomorrow, 9:00 AM");
	});

	test("a Checkpoint pinned from the raised sheet shows its whole popup clear of the forecast controls", async ({
		page,
		request,
	}) => {
		const id = await createScenarioPlan(request, "wyoming-high-wind");
		await page.goto(`/plan/${id}`);
		await expect(
			page.getByRole("button", { name: "Lower the panel" }),
		).toHaveAttribute("aria-expanded", "true");
		await expect(page.locator(".maplibregl-map")).toHaveAttribute(
			"data-routes-drawn",
			"dark",
		);

		await page
			.getByRole("article", { name: /via I-70 W/ })
			.getByRole("button", { name: /via I-70 W/ })
			.click();
		await page
			.getByRole("region", { name: "Checkpoint timeline for via I-70 W" })
			.getByRole("button", { name: /^Mile 25, / })
			.click();

		const popup = page.locator(".maplibregl-popup-content");
		await expect(popup).toContainText("ETA 8:39 AM MDT");
		const controls = page.getByRole("group", { name: "Forecast controls" });
		// The popup glides into place with the map: wait for it to settle.
		await expect(async () => {
			const p = await popup.boundingBox();
			const c = await controls.boundingBox();
			const map = await page.locator(".maplibregl-map").boundingBox();
			if (!p || !c || !map) throw new Error("not laid out yet");
			expect(p.y).toBeGreaterThanOrEqual(map.y);
			expect(p.y + p.height).toBeLessThanOrEqual(c.y);
		}).toPass({ timeout: 5_000 });
	});

	test("with the sheet raised, the map's controls stay clear of the forecast bar and of toasts", async ({
		page,
		request,
	}) => {
		const id = await createScenarioPlan(request, "wyoming-high-wind");
		await page.goto(`/plan/${id}`);
		await expect(page.locator(".maplibregl-map")).toHaveAttribute(
			"data-routes-drawn",
			"dark",
		);
		const credits = page.getByRole("button", { name: "Map credits" });
		const bar = await page
			.getByRole("group", { name: "Forecast controls" })
			.boundingBox();
		const button = await credits.boundingBox();
		if (!bar || !button) throw new Error("not laid out");
		expect(button.y + button.height).toBeLessThanOrEqual(bar.y);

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
