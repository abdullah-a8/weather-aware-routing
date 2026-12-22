import { Drawer } from "@base-ui/react/drawer";
import {
	type FocusEvent,
	type KeyboardEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { flushSync } from "react-dom";
import { usePhone, useWideScreen } from "@/hooks/use-phone";
import { cn } from "@/lib/utils";
import {
	LowerSheetContext,
	MapSheetContext,
	SheetRiderContext,
	type SheetSnap,
	TopBarContext,
} from "./map-sheet";

/**
 * Where a page's phone sheet can rest, as Base UI snap points (px above 1,
 * a share of the screen up to 1), and where it starts. Full height is the
 * same everywhere.
 */
export type SheetPoints = {
	peek: number;
	half: number;
	initial: SheetSnap;
};

/**
 * Full height leaves the top tenth of the screen: a one-line toast (8 px
 * down, about 52 px tall) stays clear of the sheet even on a 740 px phone.
 */
const FULL = 0.9;
const SNAPS: SheetSnap[] = ["peek", "half", "full"];
/** What a phone's keyboard opens for; a time field opens its own clock. */
const TEXT_FIELD =
	"textarea, input:not([type=range], [type=checkbox], [type=radio], [type=button], [type=time])";

/**
 * On a phone, the sheet; from tablets up, the column, which never moves. The
 * column clips to its own corners: Chrome (software GL, 1x screens) otherwise
 * takes the trip card's opaque sticky footer for a rectangle covering the map
 * canvas and culls the canvas under its mirror image, leaving a blank band
 * below the card. A phone's forecast bar rides outside the sheet, so phones
 * don't clip.
 */
const SHEET_OR_COLUMN =
	"inset-x-0 bottom-0 h-[90%] rounded-t-2xl [transform:translateY(calc(var(--drawer-snap-point-offset)+var(--drawer-swipe-movement-y)))] transition-transform duration-200 ease-out data-swiping:duration-0 md:inset-x-auto md:top-(--panel-inset) md:bottom-auto md:left-(--panel-inset) md:h-auto md:max-h-[calc(100%-2*var(--panel-inset))] md:w-(--panel-width) md:overflow-clip md:rounded-2xl md:[transform:none] md:transition-none md:max-lg:group-has-[[data-forecast-bar]]/main:max-h-[calc(100%-3*var(--panel-inset)-var(--forecast-bar-height))]";

/**
 * Along the top at the panel's inset, short of the map's control stack (32 px
 * at the same inset), growing downward. On very wide screens it stops at
 * 72rem and stands in the middle. Clips like the column, for the same reason.
 */
const TOP_BAR =
	"top-(--panel-inset) right-[calc(2rem+2*var(--panel-inset))] left-(--panel-inset) mx-auto max-w-6xl overflow-clip rounded-2xl xl:left-[calc(2rem+2*var(--panel-inset))]";

/** What the handle does next, cycling up and back to a peek. */
const NEXT: Record<SheetSnap, { snap: SheetSnap; label: string }> = {
	peek: { snap: "half", label: "Raise the panel halfway" },
	half: { snap: "full", label: "Raise the panel fully" },
	full: { snap: "peek", label: "Lower the panel" },
};

type MapLayoutProps = {
	/** Accessible name of the panel, e.g. "Trip". */
	label: string;
	/**
	 * What stays at the panel's top from tablets up while the rest scrolls
	 * under it, a hairline below it once it has; on a phone it scrolls with
	 * the rest of the sheet.
	 */
	header?: ReactNode;
	panel: ReactNode;
	map: ReactNode;
	sheet: SheetPoints;
	/**
	 * Brings a phone's sheet to this height while set (half for a Route's
	 * detail), then returns it where it was; the driver can still move it.
	 */
	holdAt?: SheetSnap;
	/**
	 * How the panel stands from 1024 px up: the same column as on a tablet, or
	 * one bar along the top, its content laid out for it (`useTopBar`).
	 */
	wide?: "column" | "bar";
};

/**
 * The app frame: the map fills the screen. From tablets up the panel floats
 * over its top-left corner as a column that scrolls inside (sized by the
 * `--panel-*` tokens; the map frames its content beside it). Below 1024 px a
 * forecast bar spans the bottom, so the column stops above it (the bar
 * publishes its height as `--forecast-bar-height`). From 1024 px up a page
 * can have it stand as one bar along the top instead (`wide="bar"`).
 *
 * On phones the same panel is a non-modal Base UI Drawer over the map, which
 * stays fully interactive: dragged, or stepped by its handle, between a
 * peek, half and full height, and never dismissed. Its content scrolls only
 * at full height, so below that a drag always moves the sheet. The forecast
 * bar rides on top of it; at full height it is set aside.
 */
export function MapLayout({
	label,
	header,
	panel,
	map,
	sheet,
	holdAt,
	wide = "column",
}: MapLayoutProps) {
	const phone = usePhone();
	const wideScreen = useWideScreen();
	const topBar = wide === "bar" && wideScreen && !phone;
	const [snap, setSnap] = useState(sheet.initial);
	const [held, setHeld] = useState({ holdAt, before: snap });
	if (holdAt !== held.holdAt) {
		const before = held.holdAt === undefined ? snap : held.before;
		setHeld({ holdAt, before });
		setSnap(holdAt ?? before);
	}
	const lowerSheet = useCallback(() => flushSync(() => setSnap("peek")), []);

	const host = useRef<HTMLDivElement>(null);
	// State, not a ref: the portal mounts it after the first effects have run.
	const [popup, setPopup] = useState<HTMLElement | null>(null);
	const content = useRef<HTMLDivElement>(null);
	const [rider, setRider] = useState<HTMLDivElement | null>(null);
	const points = useMemo(
		() => [sheet.peek, sheet.half, FULL],
		[sheet.peek, sheet.half],
	);
	// Below full height the content can't scroll: show its top.
	useEffect(() => {
		if (phone && snap !== "full" && content.current) {
			content.current.scrollTop = 0;
		}
	}, [phone, snap]);

	usePublishedBar(popup, topBar);

	// Focus on what the sheet hides, or in a text field (a phone's keyboard
	// will cover the lower screen), raises it to full height. Not what rides
	// on it: the forecast bar is in view until then.
	const raiseForFocus = (event: FocusEvent<HTMLElement>) => {
		const target = event.target;
		if (!phone || snap === "full" || rider?.contains(target)) return;
		const typing = target.matches(TEXT_FIELD);
		const hidden =
			target.matches(":focus-visible") &&
			target.getBoundingClientRect().bottom > window.innerHeight;
		if (typing || hidden) setSnap("full");
	};

	const sheetState = phone ? snap : undefined;
	return (
		<TopBarContext value={topBar}>
			<MapSheetContext value={sheetState ?? null}>
				<main
					data-sheet={sheetState}
					// Clipped, not hidden: focus on what a phone's sheet hides must not
					// scroll the page to it.
					className="group/main relative h-dvh overflow-clip"
				>
					<div ref={host} />
					<Drawer.Root
						open
						modal={false}
						disablePointerDismissal
						// Never dismissed: not by a swipe, Escape or a click on the map,
						// and an Escape still reaches the map's popups.
						onOpenChange={(_, details) => {
							details.cancel();
							details.allowPropagation();
						}}
						snapPoints={phone ? points : undefined}
						snapPoint={points[SNAPS.indexOf(snap)]}
						// A swipe that would dismiss it rests it on a peek instead.
						onSnapPointChange={(point, details) => {
							const next = SNAPS[points.indexOf(point as number)];
							if (!next) details.cancel();
							setSnap(next ?? "peek");
						}}
					>
						<Drawer.Portal container={host}>
							<Drawer.Viewport className="pointer-events-none absolute inset-0 z-20">
								<Drawer.Popup
									ref={setPopup}
									role="region"
									aria-label={label}
									initialFocus={false}
									data-floating-panel={topBar ? "bar" : ""}
									data-sheet={sheetState}
									data-base-ui-swipe-ignore={phone ? undefined : ""}
									onFocus={raiseForFocus}
									className={cn(
										"pointer-events-auto absolute flex flex-col bg-background shadow-(--shadow-float) outline-none",
										topBar ? TOP_BAR : SHEET_OR_COLUMN,
									)}
								>
									{phone && <SheetHandle snap={snap} onSnap={setSnap} />}
									<Drawer.Content
										ref={content}
										data-panel-scroll
										className={cn(
											"min-h-0 flex-1 overflow-y-hidden overscroll-contain group-data-[sheet=full]/main:overflow-y-auto md:rounded-2xl",
											header === undefined
												? "md:overflow-y-auto"
												: "md:flex md:flex-col md:overflow-y-hidden",
										)}
									>
										{header === undefined ? (
											panel
										) : (
											<PinnedHeader header={header}>{panel}</PinnedHeader>
										)}
									</Drawer.Content>
									{phone && (
										<div
											ref={setRider}
											inert={snap === "full"}
											// Its slider and buttons never drag the sheet.
											data-base-ui-swipe-ignore=""
											className="absolute inset-x-2 bottom-full mb-2 transition-opacity duration-200 ease-out inert:opacity-0"
										/>
									)}
								</Drawer.Popup>
							</Drawer.Viewport>
						</Drawer.Portal>
					</Drawer.Root>
					<div className="absolute inset-0">
						<LowerSheetContext value={lowerSheet}>
							<SheetRiderContext value={phone ? rider : null}>
								{map}
							</SheetRiderContext>
						</LowerSheetContext>
					</div>
				</main>
			</MapSheetContext>
		</TopBarContext>
	);
}

/**
 * While the panel stands as the top bar, marks the page with it and its
 * height (`data-top-bar`, `--top-bar-height`), so what centres over the map
 * left in view, like the toasts, stands under it (styles.css).
 */
function usePublishedBar(panel: HTMLElement | null, topBar: boolean) {
	useLayoutEffect(() => {
		if (!panel || !topBar) return;
		const page = document.documentElement;
		const publish = () =>
			page.style.setProperty("--top-bar-height", `${panel.offsetHeight}px`);
		publish();
		page.dataset.topBar = "";
		const observer =
			typeof ResizeObserver === "function" ? new ResizeObserver(publish) : null;
		observer?.observe(panel);
		return () => {
			observer?.disconnect();
			delete page.dataset.topBar;
			page.style.removeProperty("--top-bar-height");
		};
	}, [panel, topBar]);
}

/**
 * From tablets up, the header stays put and the body scrolls under it; a
 * hairline shows under the header only while the body is scrolled.
 */
function PinnedHeader({
	header,
	children,
}: {
	header: ReactNode;
	children: ReactNode;
}) {
	const [scrolled, setScrolled] = useState(false);
	return (
		<>
			<div
				data-scrolled={scrolled || undefined}
				className="shrink-0 border-b border-transparent bg-background transition-colors duration-150 md:data-scrolled:border-border"
			>
				{header}
			</div>
			<div
				data-panel-scroll
				onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
				className="md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain"
			>
				{children}
			</div>
		</>
	);
}

/**
 * The grip at the sheet's top: drag it (or the sheet), or press it to step
 * peek → half → full → peek; the arrow keys raise and lower it a step.
 */
function SheetHandle({
	snap,
	onSnap,
}: {
	snap: SheetSnap;
	onSnap: (snap: SheetSnap) => void;
}) {
	const step = (event: KeyboardEvent) => {
		const by = { ArrowUp: 1, ArrowDown: -1 }[event.key];
		if (!by) return;
		event.preventDefault();
		const index = SNAPS.indexOf(snap) + by;
		onSnap(SNAPS[Math.max(0, Math.min(SNAPS.length - 1, index))]);
	};
	return (
		<button
			type="button"
			data-sheet-handle
			aria-label={NEXT[snap].label}
			onClick={() => onSnap(NEXT[snap].snap)}
			onKeyDown={step}
			className="flex h-7 w-full shrink-0 cursor-grab touch-none items-center justify-center rounded-t-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
		>
			<span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
		</button>
	);
}
