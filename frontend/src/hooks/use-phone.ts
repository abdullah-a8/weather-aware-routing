import { useSyncExternalStore } from "react";

/** Below 768 px the panel is a bottom sheet (MapLayout) instead of a column. */
const PHONE = "(max-width: 767px)";

function phoneQuery(): MediaQueryList | null {
	return typeof window.matchMedia === "function"
		? window.matchMedia(PHONE)
		: null;
}

/** A phone: the panel is a bottom sheet over the map. */
export function isPhone(): boolean {
	return phoneQuery()?.matches ?? false;
}

function subscribe(onChange: () => void): () => void {
	const query = phoneQuery();
	query?.addEventListener?.("change", onChange);
	return () => query?.removeEventListener?.("change", onChange);
}

/** Whether the screen is a phone's, following rotation and resizing. */
export function usePhone(): boolean {
	return useSyncExternalStore(subscribe, isPhone, () => false);
}
