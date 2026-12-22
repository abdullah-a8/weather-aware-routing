import { useTopBar } from "@/components/map-sheet";
import type { PopoverContent } from "@/components/ui/popover";
import { usePhone } from "@/hooks/use-phone";

type Placement = Pick<
	React.ComponentProps<typeof PopoverContent>,
	"anchor" | "side" | "align" | "sideOffset"
>;

/**
 * Below a 40 px control in the top bar: past the bar's own 8 px padding, so
 * what opens stands clear of it.
 */
export const BELOW_TOP_BAR = 14;

/**
 * Where the trip card's popovers open: beside the card (the floating panel),
 * level with its top, so the field a setting explains stays in view.
 */
const BESIDE_CARD: Placement = {
	anchor: () => document.querySelector("[data-floating-panel]"),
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

/** Its icon buttons are 32 px tall, 4 px short of the fields' lower edge. */
const FROM_TOP_BAR: Placement = {
	...FROM_BUTTON,
	sideOffset: BELOW_TOP_BAR + 4,
};

/** Where the recorded storms and the trip settings open from their button. */
export function usePopoverPlacement(): Placement {
	const phone = usePhone();
	if (useTopBar()) return FROM_TOP_BAR;
	return phone ? FROM_BUTTON : BESIDE_CARD;
}
