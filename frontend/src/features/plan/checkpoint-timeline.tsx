import { BedDoubleIcon, Coffee02Icon } from "@hugeicons/core-free-icons";
import { type CSSProperties, memo, useEffect, useMemo, useRef } from "react";
import type { Checkpoint, RestStop, Route } from "@/api/types";
import { Icon } from "@/components/icon";
import { formatDuration, formatMileCount } from "@/lib/format";
import { riskCssVar, riskLabel } from "@/lib/risk";
import { formatZonedTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CheckpointHeading, CheckpointWeather } from "./checkpoint-facts";
import { togglePin, usePlanView, usePlanViewStore } from "./plan-view-store";
import { RiskDot } from "./risk-chip";
import {
	buildTimeline,
	describeGoverningFactor,
	restStopName,
} from "./timeline";

/**
 * Off-screen rows skip layout and paint, so a 10-mile Sampling Interval on a
 * long Route (hundreds of rows) stays smooth without a virtualiser.
 */
const ROW_STYLE: CSSProperties = {
	contentVisibility: "auto",
	containIntrinsicSize: "auto 84px",
};

/**
 * The selected Route as a strip map: each Checkpoint with its ETA, Risk Level
 * and weather, Rest Stops where they fall, and a heading per local day.
 */
export function CheckpointTimeline({ route }: { route: Route }) {
	const rows = useMemo(() => buildTimeline(route), [route]);
	return (
		<ol aria-label={`Checkpoints on ${route.label}`} className="flex flex-col">
			{rows.map((row) => {
				if (row.kind === "day") {
					return (
						<li
							key={row.key}
							className="sticky top-0 z-[1] -mx-4 flex items-center gap-2 bg-background/95 px-4 py-1.5 text-xs font-semibold backdrop-blur-sm"
						>
							{row.label}
							<span aria-hidden="true" className="h-px flex-1 bg-border" />
						</li>
					);
				}
				if (row.kind === "rest")
					return <RestRow key={row.key} stop={row.stop} />;
				return <CheckpointRow key={row.key} checkpoint={row.checkpoint} />;
			})}
		</ol>
	);
}

const CheckpointRow = memo(function CheckpointRow({
	checkpoint,
}: {
	checkpoint: Checkpoint;
}) {
	const store = usePlanViewStore();
	const index = checkpoint.index;
	const hovered = usePlanView((s) => s.hovered === index);
	const pinned = usePlanView((s) => s.pinned === index);
	const ref = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (pinned) ref.current?.scrollIntoView({ block: "nearest" });
	}, [pinned]);

	const leave = () => {
		if (store.get().hovered === index)
			store.set({ hovered: null, hoverFrom: null });
	};

	return (
		<li
			style={ROW_STYLE}
			data-hovered={hovered || undefined}
			data-pinned={pinned || undefined}
			className="relative grid grid-cols-[4rem_1.25rem_1fr] rounded-md py-2 transition-colors hover:bg-accent/60 data-hovered:bg-accent/60 data-pinned:bg-accent"
		>
			<Spine colour={riskCssVar(checkpoint.risk_level)} />
			<span className="pt-0.5 pl-1 text-xs text-muted-foreground tabular-nums">
				{formatZonedTime(checkpoint.eta_utc, checkpoint.time_zone)}
			</span>
			<span className="relative z-[1] flex justify-center pt-1">
				<RiskDot
					status={checkpoint.risk_level}
					className="size-3 ring-2 ring-background"
				/>
			</span>
			<div className="flex min-w-0 flex-col gap-1 pr-1">
				{/* The button stretches over the whole row (its ::after), so
				    the row is one target while the weather list stays outside it. */}
				<button
					ref={ref}
					type="button"
					aria-pressed={pinned}
					aria-label={[
						`Mile ${formatMileCount(checkpoint.mile)}`,
						riskLabel(checkpoint.risk_level),
						describeGoverningFactor(checkpoint) ?? "no forecast",
						formatZonedTime(checkpoint.eta_utc, checkpoint.time_zone),
					].join(", ")}
					aria-describedby={`checkpoint-${index}-weather`}
					onPointerEnter={() =>
						store.set({ hovered: index, hoverFrom: "list" })
					}
					onPointerLeave={leave}
					onFocus={() => store.set({ hovered: index, hoverFrom: "list" })}
					onBlur={leave}
					onClick={() => togglePin(store, index)}
					className="text-left outline-none after:absolute after:inset-0 after:rounded-md after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
				>
					<CheckpointHeading checkpoint={checkpoint} compact />
				</button>
				<CheckpointWeather
					id={`checkpoint-${index}-weather`}
					checkpoint={checkpoint}
				/>
			</div>
		</li>
	);
});

function RestRow({ stop }: { stop: RestStop }) {
	const glyph = stop.kind === "break" ? Coffee02Icon : BedDoubleIcon;
	return (
		<li
			style={ROW_STYLE}
			className="relative grid grid-cols-[4rem_1.25rem_1fr] py-2"
		>
			<Spine colour="var(--border)" dashed />
			<span className="pt-0.5 pl-1 text-xs text-muted-foreground tabular-nums">
				{formatZonedTime(stop.start_utc, stop.time_zone)}
			</span>
			<span className="relative z-[1] flex justify-center">
				<span className="flex size-5 items-center justify-center bg-background">
					<Icon icon={glyph} />
				</span>
			</span>
			<span className="flex flex-col pr-1">
				<span className="font-medium">{restStopName(stop.kind)}</span>
				<span className="text-xs text-muted-foreground">
					Mile {formatMileCount(stop.mile)}, from{" "}
					{formatZonedTime(stop.start_utc, stop.time_zone)} for{" "}
					{formatDuration(stop.duration_s)}
				</span>
			</span>
		</li>
	);
}

/** The road down the middle of the strip map, in the colour of the stretch. */
function Spine({ colour, dashed }: { colour: string; dashed?: boolean }) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"pointer-events-none absolute top-0 bottom-0 left-[calc(4rem+0.625rem-1.5px)] w-[3px]",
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
