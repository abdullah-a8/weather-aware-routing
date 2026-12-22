import {
	type APIRequestContext,
	test as base,
	expect,
	type Locator,
	type Page,
} from "@playwright/test";

/** The app and its API, on this machine: the only hosts a test may reach. */
const LOCAL = new Set(["127.0.0.1", "localhost"]);
/**
 * The basemap: blocked like every other host, but allowed to fail, so every
 * test also proves the map draws without it (the fallback basemap).
 */
const BASEMAP = "tiles.openfreemap.org";

type Fixtures = {
	/** Requests the browser tried to send off this machine (all aborted). */
	externalRequests: string[];
};

export const test = base.extend<Fixtures>({
	externalRequests: [
		async ({ context }, use) => {
			const attempted: string[] = [];
			await context.route(
				(url) => !LOCAL.has(url.hostname) && url.protocol !== "data:",
				(route) => {
					const url = new URL(route.request().url());
					if (url.hostname !== BASEMAP) attempted.push(url.href);
					return route.abort("blockedbyclient");
				},
			);
			await use(attempted);
			expect(
				attempted,
				"the browser must reach nothing but the app and its API (HERE, Open-Meteo, CDNs…)",
			).toEqual([]);
		},
		{ auto: true },
	],
});

export { expect };

export type ScenarioPlanOptions = {
	sampling_interval_mi?: 10 | 25 | 50;
	hours_of_service?: boolean;
};

/** Creates a Plan replaying a Scenario through the API and returns its id. */
export async function createScenarioPlan(
	request: APIRequestContext,
	slug: string,
	options: ScenarioPlanOptions = {},
): Promise<string> {
	const response = await request.post(`/api/scenarios/${slug}/plans`, {
		data: { sampling_interval_mi: 25, hours_of_service: true, ...options },
	});
	expect(response.status()).toBe(201);
	const plan: { id: string } = await response.json();
	return plan.id;
}

/**
 * Serves a basemap that loads and has a label layer, like the real one, which
 * the other tests go without. Call it before opening a page.
 */
export async function serveLabelledBasemap(page: Page) {
	await page.route(`https://${BASEMAP}/styles/*`, (route) =>
		route.fulfill({
			json: {
				version: 8,
				sources: {
					places: {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					},
				},
				layers: [
					{ id: "background", type: "background" },
					{ id: "place-labels", type: "symbol", source: "places" },
				],
			},
		}),
	);
}

/** An element's box, or a failure that names it. */
export async function boxOf(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error(`${locator} is not laid out`);
	return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}
