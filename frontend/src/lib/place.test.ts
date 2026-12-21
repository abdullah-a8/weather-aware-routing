import { describe, expect, it } from "vitest";
import { shortPlaceLabel } from "./place";

describe("shortPlaceLabel", () => {
	it("keeps the town and state", () => {
		expect(shortPlaceLabel("Denver, CO, United States")).toBe("Denver, CO");
		expect(shortPlaceLabel("Denver, CO")).toBe("Denver, CO");
		expect(shortPlaceLabel("Moab")).toBe("Moab");
	});
});
