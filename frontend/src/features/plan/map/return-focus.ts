import { isPhone } from "@/hooks/use-phone";

let returning = false;

/**
 * Whether focus is being handed back by `returnFocus`, not moved by the
 * driver: a Rest Stop doesn't preview its card for it.
 */
export function focusIsReturning(): boolean {
	return returning;
}

/**
 * Hands focus back to what opened the map's card (a timeline row, a Rest
 * Stop) once the card closes. On a phone, an opener left below the lowered
 * sheet would be focused out of sight, so the sheet's handle takes focus.
 */
export function returnFocus(opener: HTMLElement): void {
	if (!opener.isConnected) return;
	const target = hiddenUnderSheet(opener)
		? document.querySelector<HTMLElement>("[data-sheet-handle]")
		: opener;
	returning = true;
	try {
		target?.focus();
	} finally {
		returning = false;
	}
}

function hiddenUnderSheet(element: HTMLElement): boolean {
	if (!isPhone() || !element.closest("[data-floating-panel]")) return false;
	return element.getBoundingClientRect().bottom > window.innerHeight;
}
