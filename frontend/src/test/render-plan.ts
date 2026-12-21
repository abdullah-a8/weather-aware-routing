import type { Plan } from "@/api/types";
import { type ApiCall, apiError, mockApi } from "@/test/api";
import francine from "@/test/fixtures/hurricane-francine-rain.plan.json";
import wyomingCorridor from "@/test/fixtures/wyoming-high-wind.corridor.json";
import wyoming from "@/test/fixtures/wyoming-high-wind.plan.json";
import { renderApp } from "@/test/render-app";

export const WYOMING = wyoming as unknown as Plan;
export const FRANCINE = francine as unknown as Plan;
/** The Wyoming Plan as if it had been planned live (re-runnable). */
export const LIVE: Plan = { ...WYOMING, id: "live", scenario: null };

type Handler = (call: ApiCall) => Response | Promise<Response> | undefined;

/**
 * Renders the app at a Plan's path against a fake API serving the recorded
 * Plans and the Wyoming Corridor; `extra` answers any call first.
 */
export async function renderPlan(
	path: string,
	extra: Handler = () => undefined,
) {
	const plans = new Map([WYOMING, FRANCINE, LIVE].map((p) => [p.id, p]));
	const api = mockApi((call) => {
		const handled = extra(call);
		if (handled) return handled;
		const corridor = call.path.match(/^\/api\/plans\/([^/]+)\/corridor$/);
		if (corridor) return Response.json(wyomingCorridor);
		const plan = call.path.match(/^\/api\/plans\/([^/]+)$/);
		const found = plan && plans.get(plan[1]);
		if (found) return Response.json(found);
		return apiError(404, "not_found", "No such Plan.");
	});
	const app = await renderApp(path);
	return { ...app, ...api };
}
