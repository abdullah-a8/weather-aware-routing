import { describe, expect, it } from "vitest";
import wyomingJson from "@/test/fixtures/wyoming-high-wind.plan.json";
import { asPlan } from "./queries";
import type { Plan } from "./types";

const wyoming = wyomingJson as unknown as Plan;

describe("asPlan", () => {
	it("passes the Plan response through, Route geometry as [lng, lat] pairs", async () => {
		const plan = await asPlan(Promise.resolve(wyoming));

		expect(plan).toEqual(wyoming);
		expect(plan.routes[0].geometry[0]).toEqual(wyoming.routes[0].geometry[0]);
	});

	it("accepts only what the API's Plan response is typed as", () => {
		// Never called: `pnpm typecheck` fails if asPlan takes anything else.
		const misuse = () =>
			// @ts-expect-error: not a Plan response
			asPlan(Promise.resolve({ id: "plan" }));
		expect(misuse).toBeTypeOf("function");
	});
});
