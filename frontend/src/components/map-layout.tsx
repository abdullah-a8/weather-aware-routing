import { type ReactNode, useCallback, useState } from "react";
import { BrandMark } from "./brand-mark";
import { LowerSheetContext, MapSheetContext } from "./map-sheet";

type MapLayoutProps = {
	/** Accessible name of the panel, e.g. "Trip". */
	label: string;
	panel: ReactNode;
	map: ReactNode;
};

/**
 * The app frame: a docked side panel, led by the brand mark, beside a
 * full-bleed map on desktop. On small screens the map fills the screen and the panel becomes a
 * bottom sheet that can be lowered to see more of the map.
 */
export function MapLayout({ label, panel, map }: MapLayoutProps) {
	const [sheetOpen, setSheetOpen] = useState(true);
	const lowerSheet = useCallback(() => setSheetOpen(false), []);

	return (
		<div className="flex h-dvh flex-col overflow-hidden">
			<main
				data-sheet={sheetOpen ? "open" : "peek"}
				className="group/main relative min-h-0 flex-1 md:grid md:grid-cols-[minmax(22rem,25rem)_1fr] md:grid-rows-[minmax(0,1fr)]"
			>
				<section
					aria-label={label}
					data-sheet={sheetOpen ? "open" : "peek"}
					className="absolute inset-x-0 bottom-0 z-10 flex h-[62%] flex-col rounded-t-2xl border-t bg-background shadow-[0_-12px_32px_-12px_rgb(0_0_0/0.45)] transition-[height] duration-300 ease-out data-[sheet=peek]:h-28 md:static md:z-auto md:h-auto! md:rounded-none md:border-t-0 md:border-r md:shadow-none"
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
					<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
						<div className="flex items-center px-4 pt-1 md:px-5 md:pt-4">
							<BrandMark />
						</div>
						{panel}
					</div>
				</section>
				<div className="absolute inset-0 md:relative">
					<MapSheetContext value={sheetOpen ? "open" : "peek"}>
						<LowerSheetContext value={lowerSheet}>{map}</LowerSheetContext>
					</MapSheetContext>
				</div>
			</main>
		</div>
	);
}
