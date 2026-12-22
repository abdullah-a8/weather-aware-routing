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
 * Whether the panel stands as one bar along the top now, instead of a column
 * or a sheet; provided by MapLayout.
 */
export const TopBarContext = createContext(false);

export function useTopBar(): boolean {
	return useContext(TopBarContext);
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
 * panel column (tablets up, MapLayout), or from the top, the bar it can stand
 * as instead; from the bottom, a Plan's forecast bar, or on phones the sheet
 * and the bar riding on it. Measured, so the
 * camera frames content in the map left in view, whatever their size. Zero
 * for whatever isn't there.
 */
export function mapCovers(container: HTMLElement): {
	top: number;
	left: number;
	bottom: number;
} {
	const frame = container.getBoundingClientRect();
	const page = container.closest("main");
	const panel = page?.querySelector<HTMLElement>("[data-floating-panel]");
	const bar = page?.querySelector<HTMLElement>("[data-forecast-bar]");
	if (panel?.dataset.sheet) {
		return { top: 0, left: 0, bottom: sheetCover(panel, bar, frame) };
	}
	const box = panel?.getBoundingClientRect();
	const topBar = panel?.dataset.floatingPanel === "bar";
	return {
		top: box && topBar ? Math.max(0, box.bottom - frame.top) : 0,
		left: box && !topBar ? Math.max(0, box.right - frame.left) : 0,
		bottom: bar
			? Math.max(0, frame.bottom - bar.getBoundingClientRect().top)
			: 0,
	};
}

/**
 * Below this many px of map left in view, what is framed would show as a
 * speck, or not at all once the margins are taken.
 */
const MIN_FRAMED = 120;

/**
 * Whether enough map is left in view to frame something in. Not under a
 * phone's sheet at full height: wait for it to come down.
 */
export function hasRoomToFrame(container: HTMLElement): boolean {
	const { top, bottom } = mapCovers(container);
	return container.clientHeight - top - bottom >= MIN_FRAMED;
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
