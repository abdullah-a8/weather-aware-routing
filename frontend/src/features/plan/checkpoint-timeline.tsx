import { BedDoubleIcon, Coffee02Icon } from "@hugeicons/core-free-icons";
import {
	type CSSProperties,
	memo,
	type ReactNode,
	type RefObject,
	useEffect,
	useMemo,
	useRef,
} from "react";
import type { Checkpoint, RestStop, Route } from "@/api/types";
import { Dot, Dotted } from "@/components/dot";
import { Icon } from "@/components/icon";
import { useMapSheet } from "@/components/map-sheet";
import { formatDuration, formatMileCount } from "@/lib/format";
import { riskCssVar, riskLabel } from "@/lib/risk";
import { formatZonedTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { focusIsReturning } from "./map/return-focus";
import {
	togglePin,
	togglePinStop,
	usePlanView,
	usePlanViewStore,
} from "./plan-view-store";
import { RiskChip, RiskDot } from "./risk-chip";
import {
	buildTimeline,
	describeConditions,
	describeGoverningFactor,
	restStopName,
} from "./timeline";

/**
 * Off-screen rows skip layout and paint, so a 10-mile Sampling Interval on a
 * long Route (hundreds of rows) stays smooth without a virtualiser.
 */
const ROW_STYLE: CSSProperties = {
	contentVisibility: "auto",
	containIntrinsicSize: "auto 52px",
};

/**
 * The selected Route as a strip map: each Checkpoint with its ETA, Risk Level
 * and weather in two short lines, Rest Stops where they fall, and a heading
 * per local day naming its zone. The full readings are on the map's card.
 */
export function CheckpointTimeline({ route }: { route: Route }) {
	const rows = useMemo(() => buildTimeline(route), [route]);
	// The road runs from the first dot to the last, not past them.
	const events = rows.filter((row) => row.kind !== "day");
	const firstKey = events.at(0)?.key;
	const lastKey = events.at(-1)?.key;
	const list = useRef<HTMLOListElement>(null);
	return (
		<ol
			ref={list}
			aria-label={`Checkpoints on ${route.label}`}
			className="flex flex-col"
		>
			<KeepPinnedInView list={list} />
			{rows.map((row) => {
				if (row.kind === "day") {
					return (
						<li
							key={row.key}
							className="sticky top-0 z-[1] -mx-4 flex items-center gap-2 bg-background/95 px-4 py-1.5 text-xs font-semibold backdrop-blur-sm"
						>
							<span>
								{row.label}
								<Dot className="text-muted-foreground" />
								<span className="font-normal text-muted-foreground">
									{row.zone}
								</span>
							</span>
							<span aria-hidden="true" className="h-px flex-1 bg-border" />
						</li>
					);
				}
				const clock = <Clock time={row.time} zone={row.zone} />;
				const ends = {
					isFirst: row.key === firstKey,
					isLast: row.key === lastKey,
				};
				if (row.kind === "rest")
					return (
						<RestRow
							key={row.key}
							stop={row.stop}
							index={row.index}
							clock={clock}
							{...ends}
						/>
					);
				return (
					<CheckpointRow
						key={row.key}
						checkpoint={row.checkpoint}
						clock={clock}
						{...ends}
					/>
				);
			})}
		</ol>
	);
}

/**
 * Scrolls the list to the row pinned from the map. Pinning lowers a phone's
 * sheet to a peek of the panel's top, which must stay there: the row comes
 * into view once the sheet is back at full height, where its content scrolls.
 */
function KeepPinnedInView({ list }: { list: RefObject<HTMLElement | null> }) {
	const pinned = usePlanView((s) => s.pinned);
	const stopPinned = usePlanView((s) => s.stopPinned);
	const sheet = useMapSheet();
	const scrolls = sheet === null || sheet === "full";
	useEffect(() => {
		if (!scrolls || (pinned === null && stopPinned === null)) return;
		list.current
			?.querySelector("[data-pinned]")
			?.scrollIntoView({ block: "nearest" });
	}, [list, pinned, stopPinned, scrolls]);
	return null;
}

/** "8:00 AM", with the zone under it only where it isn't the day's. */
function Clock({ time, zone }: { time: string; zone: string | null }) {
	return (
		<span className="pt-0.5 pl-1 text-xs text-muted-foreground tabular-nums">
			{time}
			{zone && <span className="block text-[0.6875rem]">{zone}</span>}
		</span>
	);
}

/** Whether a row is the first or last on the road, where the spine stops at its dot. */
type Ends = { isFirst: boolean; isLast: boolean };

const CheckpointRow = memo(function CheckpointRow({
	checkpoint,
	clock,
	...ends
}: {
	checkpoint: Checkpoint;
	clock: ReactNode;
} & Ends) {
	const store = usePlanViewStore();
	const index = checkpoint.index;
	const hovered = usePlanView((s) => s.hovered === index);
	const pinned = usePlanView((s) => s.pinned === index);

	const leave = () => {
		if (store.get().hovered === index)
			store.set({ hovered: null, hoverFrom: null });
	};

	const conditions = describeConditions(checkpoint);
	const conditionsId = `checkpoint-${index}-conditions`;
	return (
		<li
			style={ROW_STYLE}
			data-hovered={hovered || undefined}
			data-pinned={pinned || undefined}
			className="relative grid grid-cols-[4rem_1.25rem_1fr] rounded-md py-1.5 transition-colors hover:bg-accent/60 data-hovered:bg-accent/60 data-pinned:bg-accent"
		>
			<Spine colour={riskCssVar(checkpoint.risk_level)} {...ends} />
			{clock}
			<span className="relative z-[1] flex justify-center pt-1">
				<RiskDot
					status={checkpoint.risk_level}
					className="size-3 ring-2 ring-background"
				/>
			</span>
			{/* The button stretches over the whole row (its ::after), so the
			    row is one target. */}
			<button
				type="button"
				aria-pressed={pinned}
				aria-label={[
					`Mile ${formatMileCount(checkpoint.mile)}`,
					riskLabel(checkpoint.risk_level),
					describeGoverningFactor(checkpoint) ?? "no forecast",
					formatZonedTime(checkpoint.eta_utc, checkpoint.time_zone),
				].join(", ")}
				aria-describedby={conditions ? conditionsId : undefined}
				onPointerEnter={() => store.set({ hovered: index, hoverFrom: "list" })}
				onPointerLeave={leave}
				onFocus={() => store.set({ hovered: index, hoverFrom: "list" })}
				onBlur={leave}
				onClick={() => togglePin(store, index)}
				className="flex min-w-0 flex-col gap-0.5 pr-1 text-left outline-none after:absolute after:inset-0 after:rounded-md after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
			>
				<span className="flex items-center gap-2">
					<span className="font-semibold tabular-nums">
						Mile {formatMileCount(checkpoint.mile)}
					</span>
					<RiskChip status={checkpoint.risk_level} />
				</span>
				<span
					id={conditionsId}
					className="text-xs text-pretty text-muted-foreground tabular-nums"
				>
					{conditions ? (
						<Dotted text={conditions} />
					) : (
						"No forecast for this ETA"
					)}
				</span>
			</button>
		</li>
	);
});

/**
 * A Rest Stop where it falls, as one button like a Checkpoint's row:
 * hover or focus previews its card on the map, a click pins it there.
 */
function RestRow({
	stop,
	index,
	clock,
	...ends
}: {
	stop: RestStop;
	index: number;
	clock: ReactNode;
} & Ends) {
	const store = usePlanViewStore();
	const hovered = usePlanView((s) => s.stopHovered === index);
	const pinned = usePlanView((s) => s.stopPinned === index);

	const hover = (on: boolean) => {
		if (on) store.set({ stopHovered: index });
		else if (store.get().stopHovered === index)
			store.set({ stopHovered: null });
	};
	const name = restStopName(stop.kind);
	const mile = `Mile ${formatMileCount(stop.mile)}`;
	const length = formatDuration(stop.duration_s);
	const glyph = stop.kind === "break" ? Coffee02Icon : BedDoubleIcon;
	return (
		<li
			style={ROW_STYLE}
			data-hovered={hovered || undefined}
			data-pinned={pinned || undefined}
			className="relative grid grid-cols-[4rem_1.25rem_1fr] rounded-md py-1.5 transition-colors hover:bg-accent/60 data-hovered:bg-accent/60 data-pinned:bg-accent"
		>
			<Spine colour="var(--border)" dashed {...ends} />
			{clock}
			<span className="relative z-[1] flex justify-center">
				<span className="flex size-5 items-center justify-center rounded-full bg-background">
					<Icon icon={glyph} />
				</span>
			</span>
			<button
				type="button"
				aria-pressed={pinned}
				aria-label={`${name}, ${mile}, from ${formatZonedTime(stop.start_utc, stop.time_zone)} for ${length}`}
				onPointerEnter={() => hover(true)}
				onPointerLeave={() => hover(false)}
				onFocus={() => {
					if (!focusIsReturning()) hover(true);
				}}
				onBlur={() => hover(false)}
				onClick={() => togglePinStop(store, index)}
				className="flex min-w-0 flex-col gap-0.5 pr-1 text-left outline-none after:absolute after:inset-0 after:rounded-md after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
			>
				<span className="font-medium">{name}</span>
				<span className="text-xs text-muted-foreground tabular-nums">
					{mile}
					<Dot />
					{length}
				</span>
			</button>
		</li>
	);
}

/**
 * The road down the middle of the strip map, in the colour of the stretch.
 * It starts and ends at the centre of the first and last dots, 1rem down
 * their rows.
 */
function Spine({
	colour,
	dashed,
	isFirst,
	isLast,
}: { colour: string; dashed?: boolean } & Ends) {
	if (isFirst && isLast) return null;
	return (
		<span
			aria-hidden="true"
			className={cn(
				"pointer-events-none absolute top-0 bottom-0 left-[calc(4rem+0.625rem-1.5px)] w-[3px]",
				isFirst && "top-4",
				isLast && "bottom-[calc(100%-1rem)]",
				dashed && "opacity-70",
			)}
			style={{
				background: dashed
					? `repeating-linear-gradient(${colour} 0 4px, transparent 4px 8px)`
					: colour,
			}}
		/>
	);
}
