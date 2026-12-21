import { createContext, useContext } from "react";

/** The phone bottom sheet over the map: raised, or lowered to a peek. */
export type SheetState = "open" | "peek";

/** Provided by MapLayout; always "open" on wider screens, where the panel is docked. */
export const MapSheetContext = createContext<SheetState>("open");

export function useMapSheet(): SheetState {
	return useContext(MapSheetContext);
}

/** Lowers the phone bottom sheet to a peek; provided by MapLayout. */
export const LowerSheetContext = createContext<() => void>(() => {});

export function useLowerSheet(): () => void {
	return useContext(LowerSheetContext);
}
