/// <reference lib="webworker" />
import { buildFieldGrid, fieldGridBuffers } from "./field";
import type { FieldGridRequest } from "./field-builder";

/** Builds a Corridor's field grid and hands its arrays back without copying. */
self.onmessage = ({ data }: MessageEvent<FieldGridRequest>) => {
	const grid = buildFieldGrid(data.cells, data.step);
	(self as DedicatedWorkerGlobalScope).postMessage(
		grid,
		fieldGridBuffers(grid),
	);
};
