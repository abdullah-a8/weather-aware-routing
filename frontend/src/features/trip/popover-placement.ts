import type { RefObject } from "react";
import { useTopBar } from "@/components/map-sheet";
import type { PopoverContent } from "@/components/ui/popover";
import { usePhone } from "@/hooks/use-phone";

type Placement = Pick<
	React.ComponentProps<typeof PopoverContent>,
	"anchor" | "side" | "align" | "sideOffset"
>;

/**
 * What opens from the panel stands by the panel, not its trigger alone. In
 * the top bar that is under the whole bar, in line with the trigger: errors
 * under the fields grow the bar, and must stay in view. By the card it is
 * the card itself. Read each time it is measured, so what is open follows the
 * bar as it grows and the panel as it turns from one into the other.
 */
export function byPanel(trigger: () => HTMLElement | null) {
	return () => {
		const from = trigger();
		const panel = document.querySelector<HTMLElement>("[data-floating-panel]");
		if (!from || !panel) return from;
		return {
			contextElement: panel,
			getBoundingClientRect: () => {
				const box = panel.getBoundingClientRect();
				if (panel.dataset.floatingPanel !== "bar") return box;
				const { left, top, width } = from.getBoundingClientRect();
				return new DOMRect(left, top, width, box.bottom - top);
			},
		};
	};
}

/**
 * Where the trip card's popovers open: beside the card, level with its top,
 * so the field a setting explains stays in view.
 */
const BESIDE_CARD: Placement = {
	side: "right",
	align: "start",
	// The gap between floating surfaces (--panel-inset).
	sideOffset: 12,
};

/**
 * On phones nothing fits beside the card, and the sheet may stand at any
 * height: from the button itself, over the sheet or the map above it,
 * whichever has the room.
 */
const FROM_BUTTON: Placement = { side: "bottom", align: "end", sideOffset: 6 };

/** Where the recorded storms and the trip settings open from their button. */
export function usePopoverPlacement(
	button: RefObject<HTMLElement | null>,
): Placement {
	const phone = usePhone();
	const topBar = useTopBar();
	if (phone) return FROM_BUTTON;
	return {
		...(topBar ? FROM_BUTTON : BESIDE_CARD),
		anchor: byPanel(() => button.current),
	};
}
