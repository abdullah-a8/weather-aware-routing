import { Collapsible } from "@base-ui/react/collapsible";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { useAppTheme } from "@/components/theme-provider";
import { usePlanView } from "@/features/plan/plan-view-store";
import { RiskDot } from "@/features/plan/risk-chip";
import { RISK_STATUSES, riskColor, riskLabel } from "@/lib/risk";
import { cn } from "@/lib/utils";
import {
	bandColours,
	HEATMAP_SCALES,
	type HeatmapLayer,
	NO_DATA_ALPHA,
} from "./scales";

/**
 * What the colours mean: the Risk Level scale of the selected Route and its
 * Checkpoints, and the scale of the heatmap layer in view, with the spec
 * thresholds marked. Collapsed by default on phones.
 */
export function MapLegend({ className }: { className?: string }) {
	const layer = usePlanView((s) => s.layer);
	const defaultOpen =
		typeof window === "undefined" ||
		!window.matchMedia("(max-width: 767px)").matches;

	return (
		<Collapsible.Root
			defaultOpen={defaultOpen}
			className={cn(
				"w-28 rounded-xl border data-open:w-52 bg-background/92 text-xs shadow-lg backdrop-blur-md",
				className,
			)}
		>
			<Collapsible.Trigger className="group flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
				Legend
				<Icon
					icon={ArrowDown01Icon}
					className="text-muted-foreground transition-transform group-data-panel-open:rotate-180"
				/>
			</Collapsible.Trigger>
			<Collapsible.Panel className="flex flex-col gap-3 px-2.5 pb-2.5">
				<section aria-label="Risk Level">
					<h2 className="mb-1 text-muted-foreground">Route and Checkpoints</h2>
					<ul className="grid grid-cols-2 gap-x-2 gap-y-0.5">
						{RISK_STATUSES.map((status) => (
							<li key={status} className="flex items-center gap-1.5">
								<RiskDot status={status} />
								{riskLabel(status)}
							</li>
						))}
					</ul>
				</section>
				{layer !== "off" && <HeatmapScale layer={layer} />}
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}

function HeatmapScale({ layer }: { layer: HeatmapLayer }) {
	const { theme } = useAppTheme();
	const scale = HEATMAP_SCALES[layer];
	const colours = bandColours(layer, theme);
	return (
		<section aria-label={`Heatmap: ${scale.label}`}>
			<h2 className="mb-1 text-muted-foreground">
				Heatmap: {scale.label}
				{scale.unit && ` (${scale.unit})`}
			</h2>
			<div className="flex h-2.5 overflow-hidden rounded-sm">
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
			<div
				className={cn(
					"relative mt-0.5 tabular-nums",
					layer !== "risk" && "h-3.5",
				)}
			>
				{layer === "risk" ? (
					<span className="text-muted-foreground">
						Low to No Travel, with the Load Rules applied
					</span>
				) : (
					scale.ticks.map((tick, i) => (
						<span
							key={tick}
							className="absolute -translate-x-1/2"
							style={{ left: `${((i + 1) / colours.length) * 100}%` }}
						>
							{tick}
						</span>
					))
				)}
			</div>
			<div className="mt-1 flex items-center gap-1.5 text-muted-foreground">
				<span
					aria-hidden="true"
					className="h-2.5 w-4 rounded-sm"
					style={{
						backgroundColor: riskColor("unknown", theme),
						opacity: NO_DATA_ALPHA + 0.25,
					}}
				/>
				No data
			</div>
		</section>
	);
}
