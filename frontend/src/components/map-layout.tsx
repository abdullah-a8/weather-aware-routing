import { type ReactNode, useCallback, useState } from "react";
import { BrandMark } from "./brand-mark";
import { LowerSheetContext, MapSheetContext } from "./map-sheet";

type MapLayoutProps = {
	/** Accessible name of the panel, e.g. "Trip". */
	label: string;
	panel: ReactNode;
	map: ReactNode;
	/**
	 * Draw the brand mark above the panel. Off for a panel that leads with it
	 * in a row of its own (the trip card, beside its buttons).
	 */
	brand?: boolean;
};

/**
 * The app frame: the map fills the screen. From tablets up the panel floats
 * over its top-left corner as a column that scrolls inside (sized by the
 * `--panel-*` tokens; the map frames its content beside it). Below 1024 px a
 * forecast bar spans the bottom, so the column stops above it (the bar
 * publishes its height as `--forecast-bar-height`). On phones the
 * panel is a bottom sheet that can be lowered to see more of the map.
 */
export function MapLayout({ label, panel, map, brand = true }: MapLayoutProps) {
	const [sheetOpen, setSheetOpen] = useState(true);
	const lowerSheet = useCallback(() => setSheetOpen(false), []);
	const sheet = sheetOpen ? "open" : "peek";

	return (
		<main
			data-sheet={sheet}
			className="group/main relative h-dvh overflow-hidden"
		>
			<section
				aria-label={label}
				data-sheet={sheet}
				data-floating-panel
				className="absolute inset-x-0 bottom-0 z-20 flex h-[62%] flex-col rounded-t-2xl bg-background shadow-(--shadow-float) transition-[height] duration-300 ease-out data-[sheet=peek]:h-28 md:inset-x-auto md:top-(--panel-inset) md:bottom-auto md:left-(--panel-inset) md:h-auto! md:max-h-[calc(100%-2*var(--panel-inset))] md:w-(--panel-width) md:rounded-2xl md:max-lg:group-has-[[data-forecast-bar]]/main:max-h-[calc(100%-3*var(--panel-inset)-var(--forecast-bar-height))]"
			>
				<button
					type="button"
					onClick={() => setSheetOpen((open) => !open)}
					aria-expanded={sheetOpen}
					aria-label={sheetOpen ? "Lower the panel" : "Raise the panel"}
					className="flex h-6 shrink-0 cursor-grab items-center justify-center rounded-t-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden"
				>
					<span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
				</button>
				<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain md:rounded-2xl">
					{brand && (
						<div className="flex items-center px-4 pt-1 md:px-5 md:pt-4">
							<BrandMark />
						</div>
					)}
					{panel}
				</div>
			</section>
			<div className="absolute inset-0">
				<MapSheetContext value={sheet}>
					<LowerSheetContext value={lowerSheet}>{map}</LowerSheetContext>
				</MapSheetContext>
			</div>
		</main>
	);
}
