import { createContext, useContext } from "react";

/** The phone bottom sheet over the map: raised, or lowered to a peek. */
export type SheetState = "open" | "peek";

/** Provided by MapLayout; always "open" on wider screens, where the panel floats. */
export const MapSheetContext = createContext<SheetState>("open");

export function useMapSheet(): SheetState {
	return useContext(MapSheetContext);
}

/** Lowers the phone bottom sheet to a peek; provided by MapLayout. */
export const LowerSheetContext = createContext<() => void>(() => {});

export function useLowerSheet(): () => void {
	return useContext(LowerSheetContext);
}

/**
 * How far what floats over the map reaches into it, in px: from the left, the
 * panel column (tablets up, MapLayout); from the bottom, a Plan's forecast
 * bar. Measured, so the camera frames content in the map left in view,
 * whatever their size. Zero for whatever isn't there.
 */
export function mapCovers(container: HTMLElement): {
	left: number;
	bottom: number;
} {
	const frame = container.getBoundingClientRect();
	const page = container.closest("main");
	const panel = page?.querySelector("[data-floating-panel]");
	const bar = page?.querySelector("[data-forecast-bar]");
	return {
		left: panel
			? Math.max(0, panel.getBoundingClientRect().right - frame.left)
			: 0,
		bottom: bar
			? Math.max(0, frame.bottom - bar.getBoundingClientRect().top)
			: 0,
	};
}
