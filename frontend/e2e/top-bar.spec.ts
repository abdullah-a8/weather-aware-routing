import type { Locator, Page } from "@playwright/test";
import { boxOf, createScenarioPlan, expect, test } from "./fixtures";

const bar = (page: Page) => page.getByRole("region", { name: "Trip" });
const popup = (page: Page) => page.locator("[data-slot=popover-content]");

/** The bar's controls, in the order they stand. */
const controls = (page: Page) => [
	page.getByRole("link", { name: "Weather-Aware Routing" }),
	page.getByRole("combobox", { name: "Origin" }),
	page.getByRole("button", { name: "Swap Origin and Destination" }),
	page.getByRole("combobox", { name: "Destination" }),
	page.getByRole("combobox", { name: "Departure Time" }),
	page.getByRole("textbox", { name: "Load Weight" }),
	page.getByRole("button", { name: "Plan routes" }),
	page.getByRole("button", { name: "Recorded storms" }),
	page.getByRole("button", { name: "Trip settings" }),
];

/** Opens the planner on the Trip of an earlier Plan (Denver to Salt Lake City). */
async function openFilled(
	page: Page,
	request: Parameters<typeof createScenarioPlan>[0],
) {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await page.goto(`/?from=${id}`);
	await expect(page.getByRole("combobox", { name: "Origin" })).toHaveValue(
		"Denver, CO",
	);
}

/** Both pins' labels sit whole in the map left under the bar. */
async function expectPinsClearOfBar(page: Page) {
	const map = page.locator(".maplibregl-map");
	const frame = await boxOf(map);
	const { bottom } = await boxOf(bar(page));
	for (const place of ["Denver, CO", "Salt Lake City, UT"]) {
		const label = await boxOf(map.getByText(place, { exact: true }));
		expect(label.y).toBeGreaterThanOrEqual(bottom);
		expect(label.x).toBeGreaterThanOrEqual(0);
		expect(label.right).toBeLessThanOrEqual(frame.right);
		expect(label.bottom).toBeLessThanOrEqual(frame.bottom);
	}
}

/** What opened stands under the bar, however far its errors have grown it. */
async function expectPopupBelowErrors(page: Page, opened: Locator) {
	await expect(async () => {
		const surface = await boxOf(bar(page));
		expect(surface.height).toBeGreaterThan(56);
		expect((await boxOf(opened)).y).toBeGreaterThanOrEqual(surface.bottom);
	}).toPass();
}

for (const [width, height] of [
	[1024, 768],
	[1440, 900],
]) {
	test.describe(`on a ${width} × ${height} screen`, () => {
		test.use({ viewport: { width, height } });

		test("the trip stands on one line along the top, clear of the map's controls", async ({
			page,
		}) => {
			await page.goto("/");
			const surface = await boxOf(bar(page));
			expect([surface.y, surface.height]).toEqual([12, 56]);
			expect(surface.x).toBeGreaterThanOrEqual(12);
			const zoom = await boxOf(page.getByRole("button", { name: "Zoom in" }));
			expect(surface.right).toBeLessThanOrEqual(zoom.x - 12);

			let left = surface.x;
			for (const control of controls(page)) {
				const box = await boxOf(control);
				expect(box.y + box.height / 2).toBe(40);
				expect(box.x).toBeGreaterThanOrEqual(left);
				left = box.right;
			}
			expect(left).toBeLessThanOrEqual(surface.right);
		});

		test("the pins stay clear of the bar as each place is chosen, and of errors under it", async ({
			page,
		}) => {
			// Stands in for HERE, which no test may reach.
			await page.route("**/api/places/suggest**", (route) => {
				const q = new URL(route.request().url()).searchParams.get("q") ?? "";
				const suggestions = [
					{ id: "a", label: "Denver, CO", lat: 39.7392, lng: -104.9903 },
					{ id: "b", label: "Salt Lake City, UT", lat: 40.7608, lng: -111.891 },
				].filter((place) => place.label.startsWith(q));
				return route.fulfill({ json: { suggestions } });
			});
			await page.goto("/");
			for (const [field, city] of [
				["Origin", "Denver"],
				["Destination", "Salt Lake"],
			]) {
				const input = page.getByRole("combobox", { name: field });
				await input.fill(city);
				const option = page.getByRole("option");
				// Under the bar, and readable however narrow the field.
				await expect(option).toBeVisible();
				const [list, surface] = [await boxOf(option), await boxOf(bar(page))];
				expect(list.y).toBeGreaterThanOrEqual(surface.bottom);
				expect(list.width).toBeGreaterThan(290);
				await option.click();
			}
			await expect(() => expectPinsClearOfBar(page)).toPass();

			await page.getByRole("button", { name: "Plan routes" }).click();
			await expect(page.getByText("Enter the load")).toBeVisible();
			await expect(() => expectPinsClearOfBar(page)).toPass();
		});

		test("errors sit under their own fields, the fields still on one line", async ({
			page,
		}) => {
			await page.goto("/");
			await page.getByRole("button", { name: "Plan routes" }).click();

			for (const [message, role, name] of [
				["Pick a start from the list", "combobox", "Origin"],
				["Pick a destination from the list", "combobox", "Destination"],
				["Enter the load", "textbox", "Load Weight"],
			] as const) {
				const error = await boxOf(page.getByText(message));
				const field = await boxOf(page.getByRole(role, { name }));
				expect(error.y).toBeGreaterThanOrEqual(field.bottom);
				expect(Math.abs(error.x - field.x)).toBeLessThanOrEqual(1);
				expect(error.right).toBeLessThanOrEqual(field.right + 16);
				expect(error.bottom).toBeLessThan((await boxOf(bar(page))).bottom);
			}
			for (const control of controls(page)) {
				const box = await boxOf(control);
				expect(box.y + box.height / 2).toBe(40);
			}
		});

		test("popovers open below the bar, under their own buttons, and leave a Gross Weight error in view", async ({
			page,
			request,
		}) => {
			await openFilled(page, request);
			const { bottom } = await boxOf(bar(page));
			for (const [trigger, edge] of [
				[page.getByRole("combobox", { name: "Departure Time" }), "x"],
				[page.getByRole("button", { name: "Recorded storms" }), "right"],
				[page.getByRole("button", { name: "Trip settings" }), "right"],
			] as const) {
				await trigger.click();
				await expect(async () => {
					const [opened, from] = [
						await boxOf(popup(page)),
						await boxOf(trigger),
					];
					expect(Math.round(opened.y - bottom)).toBe(6);
					expect(Math.round(opened[edge])).toBe(Math.round(from[edge]));
				}).toPass();
				await page.keyboard.press("Escape");
				await expect(popup(page)).toHaveCount(0);
			}

			await page.getByRole("textbox", { name: "Load Weight" }).fill("50000");
			await page.getByRole("button", { name: "Plan routes" }).click();
			await expect(page.getByText(/lb gross is over/)).toBeVisible();
			await expectPopupBelowErrors(page, popup(page));
		});

		test("what opens while errors show stands below them, not over them", async ({
			page,
		}) => {
			await page.route("**/api/places/suggest**", (route) =>
				route.fulfill({
					json: {
						suggestions: [
							{ id: "a", label: "Denver, CO", lat: 39.7392, lng: -104.9903 },
						],
					},
				}),
			);
			await page.goto("/");
			await page.getByRole("button", { name: "Plan routes" }).click();
			await expect(page.getByText("Pick a start from the list")).toBeVisible();

			for (const trigger of [
				page.getByRole("combobox", { name: "Departure Time" }),
				page.getByRole("button", { name: "Recorded storms" }),
				page.getByRole("button", { name: "Trip settings" }),
			]) {
				await trigger.click();
				await expectPopupBelowErrors(page, popup(page));
				await page.keyboard.press("Escape");
				await expect(popup(page)).toHaveCount(0);
			}
			await page.getByRole("combobox", { name: "Origin" }).fill("Den");
			await expectPopupBelowErrors(page, page.getByRole("option"));
		});

		test("planning, and its failure, leave the bar as it is, the toast under it", async ({
			page,
			request,
		}) => {
			await openFilled(page, request);
			let fail = () => {};
			const answered = new Promise<void>((resolve) => {
				fail = resolve;
			});
			await page.route("**/api/plans", async (route) => {
				await answered;
				await route.fulfill({
					status: 429,
					headers: { "Retry-After": "40" },
					json: { code: "rate_limited", message: "Too many requests." },
				});
			});
			const before = await boxOf(bar(page));
			const action = page.getByRole("button", { name: "Plan routes" });
			const button = await boxOf(action);
			await action.click();

			const progress = page.getByRole("status").filter({ hasText: "…" });
			await expect(progress).toHaveText("Finding routes…");
			expect(await boxOf(bar(page))).toEqual(before);
			const shown = await boxOf(progress.locator(".."));
			expect([shown.x, shown.width]).toEqual([button.x, button.width]);
			// The longest stage is not cut short.
			await expect(progress).toHaveText("Sampling weather…");
			expect(
				await progress.evaluate((node) => node.scrollWidth <= node.clientWidth),
			).toBe(true);

			fail();
			const toast = page.locator("[data-sonner-toast]");
			await expect(toast).toContainText("Too many requests");
			await expect(async () => {
				expect((await boxOf(toast)).y).toBeGreaterThanOrEqual(before.bottom);
			}).toPass();
			expect(await boxOf(bar(page))).toEqual(before);
			// The basemap is blocked here: its notice keeps clear too.
			const notice = await boxOf(page.getByText("Basemap unavailable"));
			expect(notice.y).toBeGreaterThanOrEqual(before.bottom);
		});
	});
}

test("on a very wide screen the bar stops growing and stands in the middle", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.goto("/");

	const surface = await boxOf(bar(page));
	expect([surface.x, surface.width]).toEqual([384, 1152]);
});

test("the window crossing 1024 px turns the card into the bar with the Trip in it, both pins clear of it", async ({
	page,
	request,
}) => {
	await page.setViewportSize({ width: 1000, height: 700 });
	await openFilled(page, request);
	const load = page.getByRole("textbox", { name: "Load Weight" });
	await load.fill("41250");
	expect((await boxOf(bar(page))).width).toBe(352);

	await page.setViewportSize({ width: 1300, height: 700 });

	await expect(load).toHaveValue("41,250");
	expect((await boxOf(bar(page))).height).toBe(56);
	await expect(() => expectPinsClearOfBar(page)).toPass();
});
