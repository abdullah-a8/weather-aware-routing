import { useCallback, useSyncExternalStore } from "react";

/** Below 768 px the panel is a bottom sheet (MapLayout) instead of a column. */
const PHONE = "(max-width: 767px)";
/** Below 420 px the forecast bar's layer choice is a menu, not five buttons. */
const NARROW_PHONE = "(max-width: 419px)";

function mediaQuery(media: string): MediaQueryList | null {
	return typeof window.matchMedia === "function"
		? window.matchMedia(media)
		: null;
}

/** A phone: the panel is a bottom sheet over the map. */
export function isPhone(): boolean {
	return mediaQuery(PHONE)?.matches ?? false;
}

/** Whether the screen matches `media`, following rotation and resizing. */
function useMedia(media: string): boolean {
	const subscribe = useCallback(
		(onChange: () => void) => {
			const query = mediaQuery(media);
			query?.addEventListener?.("change", onChange);
			return () => query?.removeEventListener?.("change", onChange);
		},
		[media],
	);
	return useSyncExternalStore(
		subscribe,
		() => mediaQuery(media)?.matches ?? false,
		() => false,
	);
}

/** Whether the screen is a phone's, following rotation and resizing. */
export function usePhone(): boolean {
	return useMedia(PHONE);
}

/** Whether the screen is a phone's under 420 px wide, like a 390 or 360 one. */
export function useNarrowPhone(): boolean {
	return useMedia(NARROW_PHONE);
}
