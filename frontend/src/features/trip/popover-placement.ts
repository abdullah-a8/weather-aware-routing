import type { RefObject } from "react";
import { useTopBar } from "@/components/map-sheet";
import type { PopoverContent } from "@/components/ui/popover";
import { usePhone } from "@/hooks/use-phone";

type Placement = Pick<
	React.ComponentProps<typeof PopoverContent>,
	"anchor" | "side" | "align" | "sideOffset"
>;

/**
 * In the top bar, what opens stands under the whole bar, in line with its
 * trigger: errors under the fields grow the bar, and must stay in view. An
 * anchor as wide as the trigger that ends where the bar does, followed as the
 * bar grows and shrinks.
 */
export function underTopBar(trigger: () => HTMLElement | null) {
	return () => {
		const from = trigger();
		const bar = document.querySelector("[data-floating-panel]");
		if (!from || !bar) return from;
		return {
			contextElement: bar,
			getBoundingClientRect: () => {
				const { left, top, width } = from.getBoundingClientRect();
				const { bottom } = bar.getBoundingClientRect();
				return new DOMRect(left, top, width, bottom - top);
			},
		};
	};
}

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

/** Where the recorded storms and the trip settings open from their button. */
export function usePopoverPlacement(
	button: RefObject<HTMLElement | null>,
): Placement {
	const phone = usePhone();
	if (useTopBar())
		return { ...FROM_BUTTON, anchor: underTopBar(() => button.current) };
	return phone ? FROM_BUTTON : BESIDE_CARD;
}
