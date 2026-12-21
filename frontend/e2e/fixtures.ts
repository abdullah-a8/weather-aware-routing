import { type APIRequestContext, test as base, expect } from "@playwright/test";

/** Live data providers: every Plan in these tests is a Scenario replay. */
const FORBIDDEN = /(^|\.)(hereapi\.com|open-meteo\.com)$/;

type Fixtures = {
	/** Requests the browser tried to send to HERE or Open-Meteo (all aborted). */
	forbiddenRequests: string[];
};

export const test = base.extend<Fixtures>({
	forbiddenRequests: [
		async ({ context }, use) => {
			const attempted: string[] = [];
			await context.route(
				(url) => FORBIDDEN.test(url.hostname),
				(route) => {
					attempted.push(route.request().url());
					return route.abort("blockedbyclient");
				},
			);
			await use(attempted);
			expect(
				attempted,
				"the browser must never call HERE or Open-Meteo",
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
