import { type KeyboardEvent, type ReactElement, useRef, useState } from "react";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { RISK_STATUSES, riskCssVar, riskLabel } from "@/lib/risk";
import { cn } from "@/lib/utils";
import { bandColours, HEATMAP_SCALES, type HeatmapLayer } from "./scales";

/**
 * What the colours on the map mean, as a slim strip at the end of the
 * forecast bar: on Risk, the Risk Levels of the heatmap, the selected Route
 * and its Checkpoints (one palette); on a Risk Factor, its banded scale with
 * the spec thresholds and unit. Each swatch names itself in a tooltip; no
 * data is a hollow ring on every layer. From tablets up it keeps one width
 * on every layer, and while Off, so the layer choice beside it never moves.
 */
export function LegendStrip({ layer }: { layer: HeatmapLayer | "off" }) {
	// On a phone the Route's own colours explain Risk, and there is no room
	// to keep: only a Risk Factor's scale shows, wrapping under the hour.
	const room = cn(
		"flex h-8 w-52 shrink-0 items-center justify-end gap-1.5 max-md:ml-auto @max-[24rem]:w-auto",
		(layer === "off" || layer === "risk") && "max-md:hidden",
	);
	if (layer === "off")
		return <div data-legend-strip aria-hidden="true" className={room} />;
	const scale = HEATMAP_SCALES[layer];
	return (
		<section
			data-legend-strip
			aria-label={`Heatmap: ${scale.label}`}
			className={room}
		>
			{layer === "risk" ? <RiskSwatches /> : <BandedScale layer={layer} />}
		</section>
	);
}

/** A tiny muted word at one end of the scale, for the eye only; none on a phone's narrow bar. */
function EndLabel({ children }: { children: string }) {
	return (
		<span
			aria-hidden="true"
			className="text-[0.6875rem] leading-none whitespace-nowrap text-muted-foreground @max-[24rem]:hidden"
		>
			{children}
		</span>
	);
}

/**
 * The Risk Levels, Low…No Travel between those two words, then past a
 * hairline Unknown as a hollow grey ring.
 */
function RiskSwatches() {
	const roving = useRoving(RISK_STATUSES.length);
	return (
		<>
			<EndLabel>Low</EndLabel>
			<ul
				aria-label="Risk Level"
				onKeyDown={roving.onKeyDown}
				className="flex items-center gap-0.5"
			>
				{RISK_STATUSES.map((status, i) => (
					<li
						key={status}
						className={cn(
							"flex items-center",
							status === "no_travel" && "gap-1.5",
							status === "unknown" && "ml-1 gap-1.5",
						)}
					>
						{status === "unknown" && <Hairline />}
						<Swatch name={riskLabel(status)} {...roving.item(i)}>
							{status === "unknown" ? (
								<NoDataRing />
							) : (
								<span
									className="block h-2.5 w-4 rounded-full @max-[24rem]:w-3"
									style={{ backgroundColor: riskCssVar(status) }}
								/>
							)}
						</Swatch>
						{status === "no_travel" && <EndLabel>No Travel</EndLabel>}
					</li>
				))}
			</ul>
		</>
	);
}

/** Sets no data apart from the scale. */
function Hairline() {
	return <span aria-hidden="true" className="h-3 w-px shrink-0 bg-border" />;
}

/** No forecast here: the same hollow grey ring on every layer. */
function NoDataRing() {
	return (
		<span
			className="block h-2.5 w-4 rounded-full"
			style={{ boxShadow: `inset 0 0 0 2px ${riskCssVar("unknown")}` }}
		/>
	);
}

/** A Risk Factor's five bands, with their edges marked below and its unit. */
function BandedScale({ layer }: { layer: Exclude<HeatmapLayer, "risk"> }) {
	const scale = HEATMAP_SCALES[layer];
	// The Risk Factor colours are the same in both themes.
	const colours = bandColours(layer, "light");
	return (
		<>
			<div className="flex w-28 flex-col gap-0.5">
				<div
					aria-hidden="true"
					className="flex h-2 overflow-hidden rounded-full"
				>
					{colours.map((colour, band) => (
						<span
							key={colour}
							className="flex-1"
							style={{
								backgroundColor: colour,
								opacity: Math.max(0.35, scale.alphas[band] + 0.25),
							}}
						/>
					))}
				</div>
				<div className="relative h-3 text-[0.625rem] leading-3 text-muted-foreground tabular-nums">
					{scale.ticks.map((tick, i) => (
						<span
							key={tick}
							data-testid="tick"
							className="absolute -translate-x-1/2"
							style={{ left: `${((i + 1) / colours.length) * 100}%` }}
						>
							{tick}
						</span>
					))}
				</div>
			</div>
			<span className="text-xs text-muted-foreground">{scale.unit}</span>
			<Hairline />
			<Swatch name="No data" tabIndex={0}>
				<NoDataRing />
			</Swatch>
		</>
	);
}

type SwatchProps = {
	name: string;
	tabIndex: number;
	ref?: (element: HTMLSpanElement | null) => void;
	children: ReactElement;
};

/** A colour named for screen readers and, on hover or focus, in a tooltip. */
function Swatch({ name, tabIndex, ref, children }: SwatchProps) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span
						ref={ref}
						role="img"
						aria-label={name}
						tabIndex={tabIndex}
						className="flex h-6 items-center rounded-sm px-px outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
					/>
				}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent>{name}</TooltipContent>
		</Tooltip>
	);
}

/**
 * One Tab stop for a row of swatches; the arrow keys, Home and End move
 * between them.
 */
function useRoving(count: number) {
	const [active, setActive] = useState(0);
	const elements = useRef<(HTMLSpanElement | null)[]>([]);
	const onKeyDown = (event: KeyboardEvent) => {
		const next = {
			ArrowRight: Math.min(count - 1, active + 1),
			ArrowLeft: Math.max(0, active - 1),
			Home: 0,
			End: count - 1,
		}[event.key];
		if (next === undefined) return;
		event.preventDefault();
		setActive(next);
		elements.current[next]?.focus();
	};
	return {
		onKeyDown,
		item: (i: number) => ({
			tabIndex: i === active ? 0 : -1,
			ref: (element: HTMLSpanElement | null) => {
				elements.current[i] = element;
			},
		}),
	};
}
