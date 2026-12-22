import type { Page } from "@playwright/test";
import {
	createScenarioPlan,
	expect,
	serveLabelledBasemap,
	test,
} from "./fixtures";

/** A Route Summary card, by Route label (e.g. "via I-80 W"). */
const card = (page: Page, label: string) =>
	page.getByRole("article", { name: new RegExp(label) });

const timeline = (page: Page, label: string) =>
	page.getByRole("region", { name: `Checkpoint timeline for ${label}` });

/** Opens a Route's detail card from its compact card in the list. */
const openRoute = (page: Page, label: string) =>
	card(page, label)
		.getByRole("button", { name: new RegExp(label) })
		.click();

/** The Forecast Hour label beside Play, read as "+0h · Thu 8:00 AM MDT". */
const hourLabel = (page: Page) =>
	page.getByRole("status").filter({ hasText: /^\+\d+h · / });

async function openPlan(page: Page, path: string) {
	await page.goto(path);
	await expect(
		page.getByRole("heading", { level: 1, name: /Denver, CO/ }),
	).toBeVisible();
}

test("replays the Wyoming Scenario and recommends I-70 over the faster, windswept I-80", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Recorded storms" }).click();
	await page.getByRole("button", { name: /High wind on I-80/ }).click();

	await expect(page).toHaveURL(/\/plan\/[\w-]+$/);
	await expect(
		page.getByRole("heading", { level: 1, name: /Denver, CO/ }),
	).toBeVisible();
	await expect(page.getByRole("article")).toHaveCount(3);

	// The Recommendation, said once and marked on its card.
	const recommendation = page.getByRole("region", { name: "Recommendation" });
	await expect(recommendation).toContainText(
		/Avoids 75 mi of No Travel on I.80 W · \+40 min/,
	);
	await expect(card(page, "via I-70 W")).toContainText("Recommended");
	await expect(card(page, "via I-80 W")).not.toContainText("Recommended");

	// I-80's card names what it loses on; its detail gives its Risk Miles
	// by level and why it ranks last.
	await expect(card(page, "via I-80 W")).toContainText("75 mi No Travel");
	await openRoute(page, "via I-80 W");
	const i80 = card(page, "via I-80 W");
	await expect(page.getByRole("article")).toHaveCount(1);
	await expect(i80).toContainText("No Travel 75 mi");
	await expect(i80).toContainText("Severe 100 mi");
	await expect(i80).toContainText(
		/Ranked below I.70 W: 75 mi No Travel, against none/,
	);
	await page.getByRole("button", { name: "All routes" }).click();
	await expect(page.getByRole("article")).toHaveCount(3);

	// A Scenario Plan is labelled, and its recorded forecast can't be refreshed:
	// its ⋯ menu only copies the link.
	await expect(
		page.getByRole("button", { name: "Recorded storm · 12 Mar 2026" }),
	).toBeVisible();
	await page.getByRole("button", { name: "More" }).click();
	await expect(page.getByRole("menuitem", { name: "Copy link" })).toBeVisible();
	await expect(
		page.getByRole("menuitem", { name: "Refresh forecast" }),
	).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(page.getByRole("menu")).toHaveCount(0);
});

test("opening a Route selects it in the link and shows its Checkpoint timeline", async ({
	page,
	request,
}) => {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await openPlan(page, `/plan/${id}`);
	// The list first, with no timeline until a Route is opened.
	await expect(page.getByRole("article")).toHaveCount(3);
	await expect(timeline(page, "via I-70 W")).toHaveCount(0);

	await openRoute(page, "via I-80 W");

	await expect(page).toHaveURL(new RegExp(`/plan/${id}\\?route=route-1$`));
	const strip = timeline(page, "via I-80 W");
	await expect(strip).toBeVisible();
	const checkpoints = strip.getByRole("button", { name: /^Mile / });
	await expect(checkpoints).toHaveCount(23);
	await expect(checkpoints.first()).toHaveAccessibleName(
		/^Mile 0, Low, .+, 8:00 AM MDT$/,
	);
	// Risk Level chips, with the wind and the Load Rules behind them.
	await expect(
		strip.getByRole("button", {
			name: /^Mile \d+, No Travel, Wind \d+ mph · load rule, /,
		}),
	).not.toHaveCount(0);
	await expect(
		strip.getByText("No Travel", { exact: true }).first(),
	).toBeVisible();
	// The 30-minute break the 8-hour limit forces near Salt Lake City.
	await expect(strip.getByText("30-minute break")).toBeVisible();
	// Its start is in the time column; its name says it in full.
	const rest = strip.getByRole("button", {
		name: "30-minute break, Mile 528, from 4:00 PM MDT for 30 min",
	});
	await expect(rest).toContainText("Mile 528 · 30 min");
	await rest.click();
	await expect(rest).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator(".maplibregl-popup")).toContainText(
		"Mile 528From 4:00 PM MDT for 30 min",
	);
});

test("the permanent link renders the same Plan and Route after a reload", async ({
	page,
	request,
}) => {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await openPlan(page, `/plan/${id}?route=route-3`);
	const selected = card(page, "via US-40 W").getByRole("button", {
		name: /via US-40 W/,
	});
	await expect(selected).toHaveAttribute("aria-current", "true");
	const summary = (await card(page, "via US-40 W").textContent()) ?? "";
	expect(summary).toContain("490 mi");

	await page.reload();

	await expect(
		page.getByRole("heading", { level: 1, name: /Denver, CO/ }),
	).toBeVisible();
	await expect(page.getByRole("article")).toHaveCount(3);
	await expect(selected).toHaveAttribute("aria-current", "true");
	await expect(card(page, "via US-40 W")).toHaveText(summary);
});

test("the heatmap layer, Forecast Hour slider and playback respond", async ({
	page,
	request,
}) => {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await openPlan(page, `/plan/${id}`);

	// Layers can be chosen once the Corridor weather has loaded.
	const layers = page.getByRole("group", { name: "Heatmap layer" });
	const wind = layers.getByRole("button", { name: "Wind" });
	await expect(wind).toBeEnabled();
	await wind.click();
	await expect(wind).toHaveAttribute("aria-pressed", "true");
	await expect(
		page.getByRole("region", { name: "Heatmap: Wind" }),
	).toBeVisible();

	// The slider steps a Forecast Hour per arrow key.
	await expect(hourLabel(page)).toHaveText("+0h · Thu 8:00 AM MDT");
	const slider = page.getByRole("slider", { name: "Forecast Hour" });
	await slider.focus();
	await slider.press("ArrowRight");
	await expect(hourLabel(page)).toHaveText("+1h · Thu 9:00 AM MDT");
	await expect(slider).toHaveAttribute("aria-valuenow", "1");

	// Play advances the hour; Pause holds it.
	await page.getByRole("button", { name: "Play the next 48 hours" }).click();
	await expect(hourLabel(page)).not.toHaveText(/^\+[01] h/);
	await page.getByRole("button", { name: "Pause" }).click();
	await expect(
		page.getByRole("button", { name: "Play the next 48 hours" }),
	).toBeVisible();
	const paused = await hourLabel(page).innerText();
	await page.waitForTimeout(700); // three Forecast Hours of playback, were it running
	await expect(hourLabel(page)).toHaveText(paused);
});

test("draws the Routes and the heatmap with no basemap, and again after a theme switch", async ({
	page,
	request,
}) => {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await openPlan(page, `/plan/${id}`);

	// Every host but the app is blocked, OpenFreeMap included: the map says so
	// and draws on its plain fallback.
	const map = page.locator(".maplibregl-map");
	await expect(map).toHaveAttribute("data-basemap", "fallback");
	const notice = page.getByText("Basemap unavailable", { exact: true });
	await expect(notice).toBeVisible();
	// Over the free map, right of the panel, not under it.
	const panel = await page.locator("[data-floating-panel]").boundingBox();
	const box = await notice.boundingBox();
	if (!panel || !box) throw new Error("not laid out");
	expect(box.x).toBeGreaterThanOrEqual(panel.x + panel.width);

	// The app marks the map once the selected Route's line is rendered and
	// once a heatmap frame is on screen.
	await expect(map).toHaveAttribute("data-routes-drawn", "dark");
	await expect(map).toHaveAttribute("data-heatmap-drawn", "dark");

	await page.getByRole("button", { name: "Switch to light theme" }).click();
	await expect(map).toHaveAttribute("data-routes-drawn", "light");
	await expect(map).toHaveAttribute("data-heatmap-drawn", "light");
	await expect(map).toHaveAttribute("data-basemap", "fallback");

	// The mark means a visible heatmap: switched Off, it goes.
	const layers = page.getByRole("group", { name: "Heatmap layer" });
	await layers.getByRole("button", { name: "Off" }).click();
	await expect(map).not.toHaveAttribute("data-heatmap-drawn");
	await layers.getByRole("button", { name: "Risk" }).click();
	await expect(map).toHaveAttribute("data-heatmap-drawn", "light");
});

test("a Corridor with no cells leaves the map, the slider and the Checkpoints working", async ({
	page,
	request,
}) => {
	// A used-up forecast budget can leave the Corridor with no cells at all.
	await page.route("**/api/plans/*/corridor", async (route) => {
		const response = await route.fetch();
		const corridor = await response.json();
		await route.fulfill({ response, json: { ...corridor, cells: [] } });
	});
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await openPlan(page, `/plan/${id}`);

	await expect(page.getByText("No weather layer for this Plan")).toBeVisible();
	await expect(
		page.getByRole("group", { name: "Heatmap layer" }).getByRole("button", {
			name: "Wind",
		}),
	).toBeDisabled();
	const map = page.locator(".maplibregl-map");
	await expect(map).toHaveAttribute("data-routes-drawn", "dark");
	await expect(page.getByText("The map can't be shown")).toHaveCount(0);

	const slider = page.getByRole("slider", { name: "Forecast Hour" });
	await slider.focus();
	await slider.press("ArrowRight");
	await expect(hourLabel(page)).toHaveText("+1h · Thu 9:00 AM MDT");

	await openRoute(page, "via I-70 W");
	await timeline(page, "via I-70 W")
		.getByRole("button", { name: /^Mile 25, / })
		.click();
	await expect(page.locator(".maplibregl-popup")).toContainText("ETA");
});

test("a Rest Stop previews its card on hover, pins it on click and closes on a click away", async ({
	page,
	request,
}) => {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await openPlan(page, `/plan/${id}`);
	// Drawn over the fallback basemap: only then does a click away count.
	await expect(page.locator(".maplibregl-map")).toHaveAttribute(
		"data-routes-drawn",
		"dark",
	);
	const popup = page.locator(".maplibregl-popup-content");
	const stop = page.getByRole("button", { name: "30-minute break, Mile 474" });

	await stop.hover();
	await expect(popup).toContainText("30-minute break");
	await expect(popup).toContainText("Mile 474From 4:00 PM MDT for 30 min");
	await page.mouse.move(1400, 700);
	await expect(popup).toHaveCount(0);

	await stop.click();
	await expect(stop).toHaveAttribute("aria-pressed", "true");
	// The map glides to it: the card stays once the pointer leaves.
	await page.mouse.move(1400, 700);
	await expect(popup).toContainText("30-minute break");
	await page.mouse.click(1400, 700);
	await expect(popup).toHaveCount(0);
	await expect(stop).toHaveAttribute("aria-pressed", "false");
});

test("the map's icon-only buttons name their action in a tooltip", async ({
	page,
	request,
}) => {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await openPlan(page, `/plan/${id}`);
	// The last tooltip may still be fading out as the next one opens.
	const tooltip = (name: string) =>
		page.locator('[data-slot="tooltip-content"]', { hasText: name });

	for (const name of ["Zoom in", "Zoom out", "Reset bearing to north"]) {
		await page.getByRole("button", { name, exact: true }).hover();
		await expect(tooltip(name)).toBeVisible();
	}

	await openRoute(page, "via I-70 W");
	await timeline(page, "via I-70 W")
		.getByRole("button", { name: /^Mile 25, / })
		.click();
	await page.getByRole("button", { name: "Close", exact: true }).hover();
	await expect(tooltip("Close")).toBeVisible();
});

test("the map fills the screen and the Plan panel floats over its top-left corner", async ({
	page,
	request,
}) => {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await openPlan(page, `/plan/${id}`);

	const map = await page.locator(".maplibregl-map").boundingBox();
	expect(map).toEqual({ x: 0, y: 0, width: 1440, height: 900 });
	const panel = await page.getByRole("region", { name: "Plan" }).boundingBox();
	if (!panel) throw new Error("the panel is not laid out");
	expect(panel.x).toBe(12);
	expect(panel.y).toBe(12);
	expect(panel.width).toBeGreaterThanOrEqual(352);
	expect(panel.width).toBeLessThanOrEqual(384);
	// The list of compact cards leaves the map below the panel in view.
	expect(panel.y + panel.height).toBeLessThan(700);
	// The map's controls stand at the same 12 px inset, top-right.
	const zoom = await page
		.getByRole("button", { name: "Zoom in" })
		.boundingBox();
	expect(zoom && [zoom.x + zoom.width, zoom.y]).toEqual([1440 - 12, 12]);

	// Taller than the screen (a Route's timeline), the panel stops 12 px
	// short and scrolls inside.
	await openRoute(page, "via I-70 W");
	await expect(timeline(page, "via I-70 W")).toBeVisible();
	const detail = await page.getByRole("region", { name: "Plan" }).boundingBox();
	expect(detail && detail.y + detail.height).toBe(888);
});

test("the map's ⓘ control credits every data source, with working links", async ({
	page,
	request,
}) => {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await openPlan(page, `/plan/${id}`);
	// Collapsed to the ⓘ until it is clicked, small in the map's bottom-right
	// corner, at the panel's inset and clear of the forecast bar.
	await expect(page.getByRole("link", { name: "OpenFreeMap" })).toHaveCount(0);
	const button = page.getByRole("button", { name: "Map credits" });
	const box = await button.boundingBox();
	const bar = await page
		.getByRole("group", { name: "Forecast controls" })
		.boundingBox();
	if (!box || !bar) throw new Error("not laid out");
	expect(Math.round(box.x + box.width)).toBe(1440 - 12);
	expect(Math.round(box.y + box.height)).toBe(900 - 12);
	expect(box.x).toBeGreaterThan(bar.x + bar.width);
	await button.click();

	const credits = page.getByRole("dialog", { name: "Map credits" });
	for (const [name, href] of [
		["Weather data by Open-Meteo.com", "https://open-meteo.com/"],
		["Routes and places by HERE", "https://www.here.com/"],
		["OpenFreeMap", "https://openfreemap.org/"],
		["© OpenMapTiles", "https://www.openmaptiles.org/"],
		["© OpenStreetMap contributors", "https://www.openstreetmap.org/copyright"],
	]) {
		const link = credits.getByRole("link", { name, exact: true });
		await expect(link).toBeVisible();
		await expect(link).toHaveAttribute("href", href);
		await expect(link).toHaveAttribute("target", "_blank");
	}
	// The credits moved here: the panel no longer lists them.
	await expect(
		page.getByRole("region", { name: "Plan" }).getByRole("link", {
			name: "Weather data by Open-Meteo.com",
		}),
	).toHaveCount(0);
});

test("moves between a Plan and the planner on a basemap with labels, each leaving its map behind", async ({
	page,
	request,
}) => {
	const crashes: string[] = [];
	page.on("pageerror", (error) => crashes.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") crashes.push(message.text());
	});
	await serveLabelledBasemap(page);
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	const map = page.locator(".maplibregl-map");
	const planner = page.getByRole("heading", { level: 1, name: "Plan a trip" });

	// The Plan, to the planner with its Trip filled in.
	await openPlan(page, `/plan/${id}`);
	await expect(map).toHaveAttribute("data-routes-drawn", "dark");
	await page.getByRole("link", { name: "Edit trip" }).click();
	await expect(planner).toBeAttached();
	await expect(map.getByText("Denver, CO", { exact: true })).toBeVisible();

	// The planner, both its places on the map, to a new Plan.
	await page.getByRole("button", { name: "Recorded storms" }).click();
	await page.getByRole("button", { name: /High wind on I-80/ }).click();
	await expect(page).toHaveURL(/\/plan\/[\w-]+$/);
	await expect(map).toHaveAttribute("data-routes-drawn", "dark");

	// And home by the app's mark.
	await page.getByRole("link", { name: "Weather-Aware Routing" }).click();
	await expect(planner).toBeAttached();
	expect(crashes).toEqual([]);
});

test("an unknown Plan link says it was not found", async ({ page }) => {
	await page.goto("/plan/no-such-plan");

	await expect(
		page.getByRole("heading", { name: "Plan not found" }),
	).toBeVisible();
	await expect(page.getByRole("link", { name: "Plan a trip" })).toBeVisible();
});

test("a page that crashes says so, and a reload brings it back", async ({
	page,
	request,
}) => {
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	// A Plan without its Recommendation, which the page can't draw.
	await page.route(`**/api/plans/${id}`, async (route) => {
		const response = await route.fetch();
		const { recommendation: _, ...plan } = await response.json();
		await route.fulfill({ response, json: plan });
	});
	await page.goto(`/plan/${id}`);

	const message = page.getByRole("alert");
	await expect(
		message.getByRole("heading", { level: 1, name: "Something went wrong" }),
	).toBeVisible();
	await expect(message).not.toContainText("undefined");
	await expect(
		message.getByRole("link", { name: "Plan a trip" }),
	).toBeVisible();

	await page.unroute(`**/api/plans/${id}`);
	await message.getByRole("button", { name: "Reload" }).click();
	await expect(
		page.getByRole("heading", { level: 1, name: /Denver, CO/ }),
	).toBeVisible();
});

test("an address with no page says it was not found, and leads to the planner", async ({
	page,
}) => {
	await page.goto("/no/such/page");

	await expect(
		page.getByRole("heading", { level: 1, name: "Page not found" }),
	).toBeVisible();
	await page.getByRole("link", { name: "Plan a trip" }).click();
	await expect(
		page.getByRole("heading", { level: 1, name: "Plan a trip" }),
	).toBeAttached();
});

/**
 * The endpoint labels sit in the map left in view: inside the map, right of
 * the floating panel and above the forecast bar.
 */
async function expectEndpointsInView(page: Page) {
	const map = page.locator(".maplibregl-map");
	const bounds = await map.boundingBox();
	const panel = await page.locator("[data-floating-panel]").boundingBox();
	const bar = await page
		.getByRole("group", { name: "Forecast controls" })
		.boundingBox();
	if (!bounds || !panel || !bar) throw new Error("the map is not laid out");
	for (const place of ["Denver, CO", "Salt Lake City, UT"]) {
		const box = await map.getByText(place, { exact: true }).boundingBox();
		if (!box) throw new Error(`${place} is not laid out`);
		expect(box.x).toBeGreaterThanOrEqual(panel.x + panel.width);
		expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width);
		expect(box.y).toBeGreaterThanOrEqual(bounds.y);
		expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
	}
}

test.describe("on a 768 × 1024 tablet", () => {
	test.use({ viewport: { width: 768, height: 1024 } });

	test("the Forecast Hour label is whole and the endpoint labels sit in the map beside the panel", async ({
		page,
		request,
	}) => {
		const id = await createScenarioPlan(request, "wyoming-high-wind");
		await openPlan(page, `/plan/${id}`);
		const map = page.locator(".maplibregl-map");
		await expect(map).toHaveAttribute("data-routes-drawn", "dark");

		const label = hourLabel(page);
		await expect(label).toHaveText("+0h · Thu 8:00 AM MDT");
		expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
			true,
		);
		// The bar spans the bottom here; the panel stops above it.
		const panel = await page.locator("[data-floating-panel]").boundingBox();
		const bar = await page
			.getByRole("group", { name: "Forecast controls" })
			.boundingBox();
		if (!panel || !bar) throw new Error("not laid out");
		expect(panel.y + panel.height).toBeLessThanOrEqual(bar.y);
		// The map's ⓘ credits stand at the right inset just above the bar.
		const credits = await page
			.getByRole("button", { name: "Map credits" })
			.boundingBox();
		if (!credits) throw new Error("not laid out");
		expect(Math.round(credits.x + credits.width)).toBe(768 - 12);
		expect(Math.round(credits.y + credits.height)).toBe(Math.round(bar.y) - 12);

		await expectEndpointsInView(page);
	});
});

test.describe("on a 768 × 1024 tablet, with no Corridor weather", () => {
	test.use({ viewport: { width: 768, height: 1024 } });

	test("the panel still stops above the forecast bar, which has grown a line for its note", async ({
		page,
		request,
	}) => {
		await page.route("**/api/plans/*/corridor", async (route) => {
			const response = await route.fetch();
			const corridor = await response.json();
			await route.fulfill({ response, json: { ...corridor, cells: [] } });
		});
		const id = await createScenarioPlan(request, "wyoming-high-wind");
		await openPlan(page, `/plan/${id}`);
		await expect(
			page.getByText("No weather layer for this Plan"),
		).toBeVisible();

		const panel = await page.locator("[data-floating-panel]").boundingBox();
		const bar = await page
			.getByRole("group", { name: "Forecast controls" })
			.boundingBox();
		if (!panel || !bar) throw new Error("not laid out");
		expect(panel.y + panel.height).toBeLessThanOrEqual(bar.y);
	});
});

for (const [width, height] of [
	[1024, 768],
	[1440, 900],
]) {
	test.describe(`on a ${width} × ${height} screen`, () => {
		test.use({ viewport: { width, height } });

		test("the forecast bar starts beside the panel and the endpoint labels sit in the map left in view", async ({
			page,
			request,
		}) => {
			const id = await createScenarioPlan(request, "wyoming-high-wind");
			await openPlan(page, `/plan/${id}`);
			await expect(page.locator(".maplibregl-map")).toHaveAttribute(
				"data-routes-drawn",
				"dark",
			);

			const panel = await page.locator("[data-floating-panel]").boundingBox();
			const bar = await page
				.getByRole("group", { name: "Forecast controls" })
				.boundingBox();
			if (!panel || !bar) throw new Error("not laid out");
			expect(bar.x).toBeGreaterThanOrEqual(panel.x + panel.width);
			// The map's ⓘ credits, at the right inset, never on the bar.
			const credits = await page
				.getByRole("button", { name: "Map credits" })
				.boundingBox();
			if (!credits) throw new Error("not laid out");
			expect(Math.round(credits.x + credits.width)).toBe(width - 12);
			expect(
				credits.y + credits.height <= bar.y || credits.x >= bar.x + bar.width,
			).toBe(true);

			await expectEndpointsInView(page);
		});
	});
}
