import { Slider } from "@base-ui/react/slider";
import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import {
	Fragment,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { usePlanView, usePlanViewStore } from "@/features/plan/plan-view-store";
import { forecastHourReadout } from "@/lib/time";
import { cn } from "@/lib/utils";
import { LayerChoice } from "./layer-choice";
import { LegendStrip } from "./legend-strip";
import type { HeatmapLayer } from "./scales";

export const LAST_HOUR = 48;
/** Playback covers the 48 hours in 16 seconds. */
const HOURS_PER_SECOND = 3;
const TICKS = [0, 6, 12, 18, 24, 30, 36, 42, 48];

type ForecastControlsProps = {
	departureUtc: string;
	originZone: string;
	/**
	 * Corridor weather is still loading, failed, or came back empty: layers
	 * can't be shown.
	 */
	weather: "loading" | "ready" | "failed" | "empty";
	/** Per layer, per Forecast Hour: whether any of the Corridor has a value. */
	dataHours?: Record<HeatmapLayer, boolean[]>;
	className?: string;
};

/**
 * The Forecast Hour slider (0–48 h from the Departure Time), Play/Pause and
 * the heatmap layer. Only this panel re-renders as the hour changes; the map
 * follows the store directly.
 */
export function ForecastControls({
	departureUtc,
	originZone,
	weather,
	dataHours,
	className,
}: ForecastControlsProps) {
	const store = usePlanViewStore();
	const playing = usePlanView((s) => s.playing);
	const layer = usePlanView((s) => s.layer);
	// Whole hours only: the label changes about three times a second in playback.
	const wholeHour = usePlanView((s) => Math.round(s.hour));
	const readout = forecastHourReadout(departureUtc, wholeHour, originZone);
	const label = `${readout.offset} · ${readout.clock}`;
	const bar = useRef<HTMLFieldSetElement>(null);
	usePlayback();
	usePublishedHeight(bar);
	const note =
		weather === "loading"
			? "Loading weather…"
			: weather === "failed"
				? "Weather layer unavailable"
				: weather === "empty"
					? "No weather layer for this Plan"
					: layer !== "off" && dataHours?.[layer][wholeHour] === false
						? "No data for this hour"
						: null;

	return (
		<fieldset
			ref={bar}
			aria-label="Forecast controls"
			data-forecast-bar
			className={cn(
				"@container flex min-w-0 flex-col gap-1 rounded-2xl bg-background px-2 py-1.5 shadow-(--shadow-float) md:gap-2 md:p-2.5",
				className,
			)}
		>
			{/* The Forecast Hour label is never cut short: on a narrower bar the
			    layer choice and the colour strip take a row of their own. */}
			<div className="flex flex-wrap items-center gap-x-2 gap-y-1 md:gap-x-3 md:gap-y-2">
				<IconButton
					variant="default"
					label={playing ? "Pause" : "Play the next 48 hours"}
					onClick={() => {
						const { hour } = store.get();
						store.set(
							playing
								? // Paused on the whole hour the label shows, not between two.
									{ playing: false, hour: Math.round(hour) }
								: { playing: true, hour: hour >= LAST_HOUR ? 0 : hour },
						);
					}}
					className="size-9 rounded-full bg-foreground text-background md:size-8 transition-transform hover:scale-105 hover:bg-foreground focus-visible:ring-ring/60 active:scale-95"
				>
					{playing ? (
						<Icon icon={PauseIcon} fill="currentColor" />
					) : (
						<Icon icon={PlayIcon} className="ml-0.5" fill="currentColor" />
					)}
				</IconButton>
				{/* The hours since departure as a quiet pill, then the clock; read
				    as "+13h · Thu 9:00 PM MDT". */}
				<output
					aria-live="off"
					className="mr-auto flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap tabular-nums"
				>
					<span className="rounded-full bg-muted px-1.5 text-xs leading-5 font-medium text-muted-foreground">
						{readout.offset}
					</span>
					<span className="sr-only"> · </span>
					{readout.clock}
				</output>
				{/* From tablets up, on a bar under 42rem the layer choice and the
				    strip share a row of their own; on a phone the layer choice
				    stays beside the hour and the strip, when shown, wraps. */}
				<div className="flex items-center gap-3 max-md:contents md:@max-[42rem]:w-full md:@max-[42rem]:justify-between">
					<LayerChoice disabled={weather !== "ready"} />
					<LegendStrip layer={layer} />
				</div>
			</div>
			<HourSlider label={label} />
			<HourScale />
			{note && <p className="text-xs text-muted-foreground">{note}</p>}
		</fieldset>
	);
}

/**
 * Under the slider: a quiet mark every 6 hours and, a little below and
 * clear of them, a name every 12 ("0h" … "48h"), the first and last flush
 * with the slider's ends.
 */
function HourScale() {
	return (
		<div
			aria-hidden="true"
			data-hour-scale
			className="relative mx-2 h-[1.0625rem] text-[0.6875rem] md:h-[1.1875rem] leading-none text-muted-foreground tabular-nums"
		>
			{TICKS.map((tick) => {
				const left = `${(tick / LAST_HOUR) * 100}%`;
				const end =
					tick === 0 ? "start" : tick === LAST_HOUR ? "end" : undefined;
				return (
					<Fragment key={tick}>
						<span
							data-hour-tick
							className="absolute top-0 h-1 w-px -translate-x-1/2 bg-muted-foreground/35"
							style={{ left }}
						/>
						{tick % 12 === 0 && (
							<span
								data-hour-label={end ?? ""}
								className={cn(
									"absolute top-1.5 whitespace-nowrap md:top-2",
									end === "start"
										? ""
										: end === "end"
											? "-translate-x-full"
											: "-translate-x-1/2",
								)}
								style={{ left }}
							>
								{tick}h
							</span>
						)}
					</Fragment>
				);
			})}
		</div>
	);
}

/**
 * The only part that follows every playback frame (the thumb glides through
 * fractional hours), so it is its own small component.
 */
function HourSlider({ label }: { label: string }) {
	const store = usePlanViewStore();
	const hour = usePlanView((s) => s.hour);
	return (
		<Slider.Root
			value={hour}
			min={0}
			max={LAST_HOUR}
			step={1}
			largeStep={6}
			onValueChange={(value) =>
				store.set({ hour: value as number, playing: false })
			}
			className="px-2"
		>
			<Slider.Control className="relative flex h-5 w-full touch-none items-center select-none md:h-6">
				<Slider.Track className="relative h-1.5 w-full rounded-full bg-muted">
					<Slider.Indicator className="rounded-full bg-foreground/70" />
					<Slider.Thumb
						aria-label="Forecast Hour"
						getAriaValueText={() => label}
						className="block size-4 rounded-full border-2 border-background bg-foreground shadow-md outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
					/>
				</Slider.Track>
			</Slider.Control>
		</Slider.Root>
	);
}

/**
 * Keeps the bar's height on the page as `--forecast-bar-height`: below
 * 1024 px the floating panel stops above the bar (MapLayout), however many
 * lines the bar has.
 */
function usePublishedHeight(bar: RefObject<HTMLElement | null>) {
	useLayoutEffect(() => {
		const element = bar.current;
		const page = element?.closest("main");
		if (!element || !page) return;
		const publish = () =>
			page.style.setProperty(
				"--forecast-bar-height",
				`${element.getBoundingClientRect().height}px`,
			);
		publish();
		const observer =
			typeof ResizeObserver === "function" ? new ResizeObserver(publish) : null;
		observer?.observe(element);
		return () => {
			observer?.disconnect();
			page.style.removeProperty("--forecast-bar-height");
		};
	}, [bar]);
}

/**
 * Advances the Forecast Hour while playing: smoothly, in fractions of an
 * hour; or, with reduced motion, a whole hour at a time. Stops at 48 h.
 */
function usePlayback() {
	const store = usePlanViewStore();
	const playing = usePlanView((s) => s.playing);

	useEffect(() => {
		if (!playing) return;
		const stepped = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		if (stepped) {
			const timer = setInterval(() => {
				const next = Math.min(LAST_HOUR, Math.floor(store.get().hour) + 1);
				store.set({ hour: next, playing: next < LAST_HOUR });
			}, 600);
			return () => clearInterval(timer);
		}
		let frame = 0;
		let last = performance.now();
		const tick = (now: number) => {
			const next = Math.min(
				LAST_HOUR,
				store.get().hour + ((now - last) / 1000) * HOURS_PER_SECOND,
			);
			last = now;
			store.set({ hour: next, playing: next < LAST_HOUR });
			if (next < LAST_HOUR) frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [playing, store]);
}
