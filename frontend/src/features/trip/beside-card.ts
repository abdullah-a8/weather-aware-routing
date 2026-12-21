import type { PopoverContent } from "@/components/ui/popover";

type Placement = Pick<
	React.ComponentProps<typeof PopoverContent>,
	"anchor" | "side" | "align" | "sideOffset"
>;

/**
 * Where the trip card's popovers open: beside the card (the floating panel),
 * level with its top, so the field a setting explains stays in view. On
 * phones, where nothing fits beside it, above the sheet.
 */
export const BESIDE_CARD: Placement = {
	anchor: () => document.querySelector("[data-floating-panel]"),
	side: "right",
	align: "start",
	// The gap between floating surfaces (--panel-inset).
	sideOffset: 12,
};
