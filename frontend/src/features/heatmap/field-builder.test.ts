import { afterEach, describe, expect, it, vi } from "vitest";
import type { CorridorCell } from "@/api/types";
import { buildFieldGridOffThread } from "./field-builder";

const CELLS = [
	{ lat: 40, lng: -105 },
	{ lat: 40, lng: -104.75 },
] as CorridorCell[];

describe("buildFieldGridOffThread", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("builds the grid on the main thread when the Worker cannot even be created", async () => {
		vi.stubGlobal(
			"Worker",
			class {
				constructor() {
					throw new DOMException("blocked by policy", "SecurityError");
				}
			},
		);

		const grid = await buildFieldGridOffThread(
			CELLS,
			0.25,
			new AbortController().signal,
		);

		expect(grid.width).toBeGreaterThan(1);
		expect(grid.cellCount).toBe(2);
	});

	it("builds the grid on the main thread when the Worker refuses the request", async () => {
		const terminate = vi.fn();
		vi.stubGlobal(
			"Worker",
			class {
				onmessage = null;
				onerror = null;
				terminate = terminate;
				postMessage() {
					throw new DOMException("could not clone", "DataCloneError");
				}
			},
		);

		const grid = await buildFieldGridOffThread(
			CELLS,
			0.25,
			new AbortController().signal,
		);

		expect(grid.cellCount).toBe(2);
		expect(terminate).toHaveBeenCalled();
	});
});
