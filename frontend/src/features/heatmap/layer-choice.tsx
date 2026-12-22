import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { ArrowDown01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuTrigger } from "@/components/ui/menu";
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
import { useNarrowPhone } from "@/hooks/use-phone";
import { HEATMAP_SCALES } from "./scales";

type Layer = PlanViewState["layer"];

const LAYER_CHOICES: {
	value: Layer;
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

/**
 * The heatmap layer: five segments, or on a phone under 420 px, where they
 * don't fit beside the hour, one compact menu button naming the layer.
 */
export function LayerChoice({ disabled }: { disabled: boolean }) {
	const store = usePlanViewStore();
	const layer = usePlanView((s) => s.layer);
	const narrow = useNarrowPhone();
	const choose = (next: Layer) => store.set({ layer: next });
	return narrow ? (
		<LayerMenu layer={layer} disabled={disabled} onChoose={choose} />
	) : (
		<ToggleGroup
			aria-label="Heatmap layer"
			variant="segmented"
			spacing={0.5}
			value={[layer]}
			disabled={disabled}
			onValueChange={(values: string[]) => {
				const next = values[0] as Layer | undefined;
				if (next) choose(next);
			}}
		>
			{LAYER_CHOICES.map((choice) => (
				<LayerSegment key={choice.value} {...choice} />
			))}
		</ToggleGroup>
	);
}

function LayerSegment({ value, label, hint }: (typeof LAYER_CHOICES)[number]) {
	const item = (
		<ToggleGroupItem
			value={value}
			// The whole height of the track takes a touch, not just the segment.
			className="relative h-8 px-2 text-xs after:absolute after:inset-x-0 after:-inset-y-0.5 md:h-7 md:px-2.5 md:@max-[40rem]:px-2"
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

/** One 36 px button naming the layer, opening the five as radio items. */
function LayerMenu({
	layer,
	disabled,
	onChoose,
}: {
	layer: Layer;
	disabled: boolean;
	onChoose: (layer: Layer) => void;
}) {
	const current =
		LAYER_CHOICES.find((choice) => choice.value === layer) ?? LAYER_CHOICES[0];
	return (
		<Menu>
			<MenuTrigger
				disabled={disabled}
				render={
					<Button
						variant="outline"
						aria-label={`Heatmap layer: ${current.label}`}
						className="h-9 gap-1 px-2.5 text-xs"
					/>
				}
			>
				{current.label}
				<Icon icon={ArrowDown01Icon} className="text-muted-foreground" />
			</MenuTrigger>
			<MenuContent side="top" align="end" className="min-w-36">
				<MenuPrimitive.RadioGroup
					value={layer}
					onValueChange={(value) => onChoose(value as Layer)}
				>
					{LAYER_CHOICES.map((choice) => (
						<MenuPrimitive.RadioItem
							key={choice.value}
							value={choice.value}
							closeOnClick
							className="flex h-9 cursor-default items-center gap-2.5 rounded-lg px-2.5 outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
						>
							<span className="flex-1">{choice.label}</span>
							<MenuPrimitive.RadioItemIndicator className="text-primary">
								<Icon icon={Tick02Icon} />
							</MenuPrimitive.RadioItemIndicator>
						</MenuPrimitive.RadioItem>
					))}
				</MenuPrimitive.RadioGroup>
			</MenuContent>
		</Menu>
	);
}
