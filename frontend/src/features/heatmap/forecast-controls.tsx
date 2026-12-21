import { Slider } from "@base-ui/react/slider";
import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import {
	type PlanViewState,
	usePlanView,
	usePlanViewStore,
} from "@/features/plan/plan-view-store";
import { forecastHourLabel } from "@/lib/time";
import { cn } from "@/lib/utils";
import { HEATMAP_SCALES, type HeatmapLayer } from "./scales";

export const LAST_HOUR = 48;
/** Playback covers the 48 hours in 16 seconds. */
const HOURS_PER_SECOND = 3;
const TICKS = [0, 6, 12, 18, 24, 30, 36, 42, 48];

const LAYER_CHOICES: {
	value: PlanViewState["layer"];
	label: string;
	/** Only where the short label leaves something out. */
	hint?: string;
}[] = [
	{ value: "risk", label: "Risk", hint: HEATMAP_SCALES.risk.label },
	{ value: "wind", label: "Wind" },
	{ value: "rain", label: "Rain" },
	{ value: "snow", label: "Snow" },
	{ value: "off", label: "Off", hint: "Hide the heatmap" },
];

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
	const label = forecastHourLabel(departureUtc, wholeHour, originZone);
	const bar = useRef<HTMLFieldSetElement>(null);
	usePlayback();
	usePublishedHeight(bar);
	const note =
		weather === "loading"
			? "Loading Corridor weather…"
			: weather === "failed"
				? "Corridor weather couldn't be loaded; the Routes are still accurate."
				: weather === "empty"
					? "Corridor weather is unavailable for this Plan."
					: layer !== "off" && dataHours?.[layer][wholeHour] === false
						? "No forecast data for this hour."
						: null;

	return (
		<fieldset
			ref={bar}
			aria-label="Forecast controls"
			data-forecast-bar
			className={cn(
				"@container flex min-w-0 flex-col gap-1.5 rounded-2xl bg-background p-2 shadow-(--shadow-float) sm:gap-2 sm:p-2.5",
				className,
			)}
		>
			{/* On a narrow map the layer choice wraps to a row of its own, so the
			    Forecast Hour label is never cut short. */}
			<div className="flex flex-wrap items-center gap-2">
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
					className="rounded-full bg-foreground text-background transition-transform hover:scale-105 hover:bg-foreground focus-visible:ring-ring/60 active:scale-95"
				>
					{playing ? (
						<Icon icon={PauseIcon} fill="currentColor" />
					) : (
						<Icon icon={PlayIcon} className="ml-0.5" fill="currentColor" />
					)}
				</IconButton>
				<output
					aria-live="off"
					className="min-w-0 flex-1 truncate text-sm font-semibold tabular-nums"
				>
					{label}
				</output>
				<ToggleGroup
					aria-label="Heatmap layer"
					variant="outline"
					size="sm"
					spacing={0}
					value={[layer]}
					disabled={weather !== "ready"}
					onValueChange={(values: string[]) => {
						const next = values[0] as PlanViewState["layer"] | undefined;
						if (next) store.set({ layer: next });
					}}
					className="hidden shrink-0 lg:flex"
				>
					{LAYER_CHOICES.map((choice) => (
						<LayerChoice key={choice.value} {...choice} />
					))}
				</ToggleGroup>
				<MobileLayerSelect
					layer={layer}
					disabled={weather !== "ready"}
					onChange={(next) => store.set({ layer: next })}
				/>
			</div>
			<HourSlider label={label} />
			<div
				aria-hidden="true"
				className="relative mx-2 h-3.5 text-[0.6875rem] text-muted-foreground"
			>
				{TICKS.map((tick) => (
					<span
						key={tick}
						className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
						style={{ left: `${(tick / LAST_HOUR) * 100}%` }}
					>
						<span className="h-1 w-px bg-current" />
						{tick % 12 === 0 && (
							<span className="leading-none whitespace-nowrap tabular-nums">
								{tick} h
							</span>
						)}
					</span>
				))}
			</div>
			{note && <p className="text-xs text-muted-foreground">{note}</p>}
		</fieldset>
	);
}

function LayerChoice({ value, label, hint }: (typeof LAYER_CHOICES)[number]) {
	const item = (
		<ToggleGroupItem
			value={value}
			className="h-7 px-2 text-xs aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90"
		>
			{label}
		</ToggleGroupItem>
	);
	if (!hint) return item;
	return (
		<Tooltip>
			<TooltipTrigger render={item} />
			<TooltipContent>{hint}</TooltipContent>
		</Tooltip>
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
			<Slider.Control className="relative flex h-6 w-full touch-none items-center select-none">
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

/** Where the map is narrow the layer choice is a native select, one tap wide. */
function MobileLayerSelect({
	layer,
	disabled,
	onChange,
}: {
	layer: PlanViewState["layer"];
	disabled: boolean;
	onChange: (layer: PlanViewState["layer"]) => void;
}) {
	return (
		<select
			aria-label="Heatmap layer"
			value={layer}
			disabled={disabled}
			onChange={(e) => onChange(e.target.value as PlanViewState["layer"])}
			className="h-7 w-32 shrink-0 rounded-md border bg-background px-1.5 text-xs @max-[22rem]:w-full lg:hidden"
		>
			{LAYER_CHOICES.map((choice) => (
				<option key={choice.value} value={choice.value}>
					{choice.value === "off" ? "Off" : HEATMAP_SCALES[choice.value].label}
				</option>
			))}
		</select>
	);
}

/**
 * Advances the Forecast Hour while playing: smoothly, in fractions of an
 * hour; or, with reduced motion, a whole hour at a time. Stops at 48 h.
 */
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
