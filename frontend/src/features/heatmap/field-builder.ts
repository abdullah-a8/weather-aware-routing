import type { CorridorCell } from "@/api/types";
import { buildFieldGrid, type FieldGrid } from "./field";

export type FieldGridRequest = {
	cells: Pick<CorridorCell, "lat" | "lng">[];
	step: number;
};

/**
 * Builds a Corridor's field grid off the main thread, in a Web Worker, so a
 * large Corridor never holds up the Routes or the controls. Where there is no
 * Worker (tests), it cannot be started, or it fails, the grid is built in a
 * later task instead.
 * Aborting drops the result (and stops the worker).
 */
export function buildFieldGridOffThread(
	cells: readonly CorridorCell[],
	step: number,
	signal: AbortSignal,
): Promise<FieldGrid> {
	const request: FieldGridRequest = {
		cells: cells.map(({ lat, lng }) => ({ lat, lng })),
		step,
	};
	if (typeof Worker === "undefined") return inLaterTask(request, signal);
	return new Promise((resolve, reject) => {
		let worker: Worker | undefined;
		const stop = () => {
			worker?.terminate();
			reject(signal.reason);
		};
		const fallBack = () => {
			signal.removeEventListener("abort", stop);
			worker?.terminate();
			inLaterTask(request, signal).then(resolve, reject);
		};
		try {
			worker = new Worker(new URL("./field.worker.ts", import.meta.url), {
				type: "module",
				name: "corridor-field",
			});
			signal.addEventListener("abort", stop, { once: true });
			worker.onmessage = ({ data }: MessageEvent<FieldGrid>) => {
				signal.removeEventListener("abort", stop);
				worker?.terminate();
				resolve(data);
			};
			worker.onerror = (event) => {
				event.preventDefault();
				fallBack();
			};
			worker.postMessage(request);
		} catch {
			// Workers blocked (e.g. by a content policy) or the request refused.
			fallBack();
		}
	});
}

function inLaterTask(
	{ cells, step }: FieldGridRequest,
	signal: AbortSignal,
): Promise<FieldGrid> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => resolve(buildFieldGrid(cells, step)), 0);
		signal.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				reject(signal.reason);
			},
			{ once: true },
		);
	});
}
