import type { PopoverContent } from "@/components/ui/popover";
import { usePhone } from "@/hooks/use-phone";

type Placement = Pick<
	React.ComponentProps<typeof PopoverContent>,
	"anchor" | "side" | "align" | "sideOffset"
>;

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

export function useBesideCard(): Placement {
	return usePhone() ? FROM_BUTTON : BESIDE_CARD;
}
