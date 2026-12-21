import { createContext, useContext } from "react";

/**
 * Where a phone's bottom sheet rests: a peek of the panel's top, half the
 * screen, or nearly all of it.
 */
export type SheetSnap = "peek" | "half" | "full";

/** Provided by MapLayout; null from tablets up, where the panel floats. */
export const MapSheetContext = createContext<SheetSnap | null>(null);

export function useMapSheet(): SheetSnap | null {
	return useContext(MapSheetContext);
}

/**
 * Lowers a phone's sheet to a peek, at once, so the map can measure the room
 * it leaves; provided by MapLayout.
 */
export const LowerSheetContext = createContext<() => void>(() => {});

export function useLowerSheet(): () => void {
	return useContext(LowerSheetContext);
}

/**
 * On phones, the element riding on top of the sheet, where the forecast bar
 * goes so it follows every drag; null from tablets up. Provided by MapLayout.
 */
export const SheetRiderContext = createContext<HTMLElement | null>(null);

export function useSheetRider(): HTMLElement | null {
	return useContext(SheetRiderContext);
}

/**
 * How far what floats over the map reaches into it, in px: from the left, the
 * panel column (tablets up, MapLayout); from the bottom, a Plan's forecast
 * bar, or on phones the sheet and the bar riding on it. Measured, so the
 * camera frames content in the map left in view, whatever their size. Zero
 * for whatever isn't there.
 */
export function mapCovers(container: HTMLElement): {
	left: number;
	bottom: number;
} {
	const frame = container.getBoundingClientRect();
	const page = container.closest("main");
	const panel = page?.querySelector<HTMLElement>("[data-floating-panel]");
	const bar = page?.querySelector<HTMLElement>("[data-forecast-bar]");
	if (panel?.dataset.sheet) {
		return { left: 0, bottom: sheetCover(panel, bar, frame) };
	}
	return {
		left: panel
			? Math.max(0, panel.getBoundingClientRect().right - frame.left)
			: 0,
		bottom: bar
			? Math.max(0, frame.bottom - bar.getBoundingClientRect().top)
			: 0,
	};
}

/**
 * How far up a phone's sheet reaches, with the bar riding on it unless the
 * bar is set aside (inert, at full height): where it rests once settled on
 * its snap point, even while it still glides there. The sheet stands on the
 * map's bottom edge; Base UI translates it down by its snap point offset.
 */
function sheetCover(
	sheet: HTMLElement,
	bar: HTMLElement | null | undefined,
	frame: DOMRect,
): number {
	const offset =
		Number.parseFloat(sheet.style.getPropertyValue(SNAP_OFFSET)) || 0;
	const settledTop = frame.bottom - (sheet.offsetHeight - offset);
	const shift = settledTop - sheet.getBoundingClientRect().top;
	const riding = bar && !bar.closest("[inert]") && sheet.contains(bar);
	const top = riding
		? Math.min(settledTop, bar.getBoundingClientRect().top + shift)
		: settledTop;
	return Math.max(0, frame.bottom - top);
}

/** Set by Base UI's Drawer.Popup on the sheet. */
const SNAP_OFFSET = "--drawer-snap-point-offset";
