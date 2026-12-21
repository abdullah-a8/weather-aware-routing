import { Settings02Icon } from "@hugeicons/core-free-icons";
import { type ReactNode, useRef } from "react";
import { type Control, Controller, useWatch } from "react-hook-form";
import { HelpTip } from "@/components/help-tip";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { useBesideCard } from "./beside-card";
import {
	DEFAULT_TARE_LB,
	SAMPLING_INTERVALS,
	type TripFormValues,
	type ValidTrip,
} from "./trip-schema";
import { WeightInput } from "./weight-input";

/**
 * Why the settings are open: the driver opened them (focus goes in as usual),
 * a Tare Weight problem needs fixing (focus goes to it), or they only show
 * the Tare behind a Gross Weight problem (focus stays on the Load).
 */
export type SettingsFocus = "default" | "tare" | "keep";

type TripSettingsProps = {
	control: Control<TripFormValues, unknown, ValidTrip>;
	open: boolean;
	focus: SettingsFocus;
	onOpenChange: (open: boolean) => void;
	/** After the Tare Weight changes, e.g. to recheck the Gross Weight. */
	onTareChange?: () => void;
	disabled?: boolean;
};

const LABEL = "Trip settings";

/**
 * Sampling Interval, Tare Weight and Hours of Service: sensible defaults,
 * rarely changed, so they sit behind ⚙, which shows a dot once any differs.
 */
export function TripSettings({
	control,
	open,
	focus,
	onOpenChange,
	onTareChange,
	disabled,
}: TripSettingsProps) {
	const [interval, tare, hos] = useWatch({
		control,
		name: ["sampling_interval_mi", "tare_weight_lb", "hours_of_service"],
	});
	const changed = interval !== 25 || tare !== DEFAULT_TARE_LB || !hos;
	const tareRef = useRef<HTMLInputElement | null>(null);
	const besideCard = useBesideCard();

	return (
		<Popover open={open} onOpenChange={onOpenChange}>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<Button
									variant="ghost"
									size="icon"
									disabled={disabled}
									aria-label={LABEL}
									aria-describedby={
										changed ? "trip-settings-changed" : undefined
									}
									className="relative text-muted-foreground"
								/>
							}
						/>
					}
				>
					<Icon icon={Settings02Icon} />
					{changed && (
						<span
							aria-hidden="true"
							className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary ring-2 ring-background"
						/>
					)}
				</TooltipTrigger>
				<TooltipContent>{LABEL}</TooltipContent>
			</Tooltip>
			<span id="trip-settings-changed" hidden>
				Changed from the defaults
			</span>
			<PopoverContent
				{...besideCard}
				initialFocus={
					focus === "tare" ? tareRef : focus === "keep" ? false : true
				}
				className="flex flex-col gap-4"
			>
				<PopoverTitle>{LABEL}</PopoverTitle>
				<Controller
					control={control}
					name="sampling_interval_mi"
					render={({ field }) => (
						<div className="flex flex-col gap-1.5">
							<SettingLabel
								id="sampling-label"
								help={
									<HelpTip id="sampling-help" topic="sampling interval">
										Road distance between checkpoints
									</HelpTip>
								}
							>
								Sampling interval
							</SettingLabel>
							<ToggleGroup
								aria-labelledby="sampling-label"
								aria-describedby="sampling-help"
								variant="outline"
								spacing={0}
								value={[String(field.value)]}
								onValueChange={(values: string[]) => {
									const next = Number(values[0]);
									if (next) field.onChange(next);
								}}
								className="grid w-full grid-cols-3"
							>
								{SAMPLING_INTERVALS.map((mi) => (
									<ToggleGroupItem
										key={mi}
										value={String(mi)}
										className="h-9 tabular-nums aria-pressed:bg-foreground aria-pressed:font-semibold aria-pressed:text-background aria-pressed:hover:bg-foreground/90"
									>
										{mi} mi
									</ToggleGroupItem>
								))}
							</ToggleGroup>
						</div>
					)}
				/>
				<Controller
					control={control}
					name="tare_weight_lb"
					render={({ field, fieldState }) => (
						<div className="flex flex-col gap-1.5">
							<SettingLabel
								htmlFor="tare_weight_lb"
								help={
									<HelpTip id="tare_weight_lb-help" topic="tare weight">
										The empty truck and trailer
									</HelpTip>
								}
							>
								Tare weight
							</SettingLabel>
							<WeightInput
								id="tare_weight_lb"
								ref={(node) => {
									field.ref(node);
									tareRef.current = node;
								}}
								value={field.value}
								onChange={(value) => {
									field.onChange(value);
									onTareChange?.();
								}}
								onBlur={field.onBlur}
								aria-invalid={fieldState.invalid || undefined}
								aria-describedby="tare_weight_lb-help tare_weight_lb-error"
								className="h-9"
							/>
							<FieldError
								id="tare_weight_lb-error"
								errors={[fieldState.error]}
							/>
						</div>
					)}
				/>
				<Controller
					control={control}
					name="hours_of_service"
					render={({ field }) => (
						<div className="flex items-center justify-between gap-3">
							<SettingLabel
								htmlFor="hours_of_service"
								help={
									<HelpTip id="hours_of_service-help" topic="hours of service">
										Adds the 30-minute breaks and 10-hour rests federal limits
										require
									</HelpTip>
								}
							>
								Hours of service
							</SettingLabel>
							<Switch
								id="hours_of_service"
								nativeButton
								render={<button type="button" />}
								checked={field.value}
								onCheckedChange={field.onChange}
								aria-describedby="hours_of_service-help"
							/>
						</div>
					)}
				/>
			</PopoverContent>
		</Popover>
	);
}

/**
 * A setting's name with its ⓘ. The ⓘ sits beside the label, not inside it,
 * so pointing at it never toggles or focuses the control.
 */
function SettingLabel({
	id,
	htmlFor,
	help,
	children,
}: {
	/** For a group the label names by `aria-labelledby`. */
	id?: string;
	/** For a single control. */
	htmlFor?: string;
	help: ReactNode;
	children: string;
}) {
	return (
		<div className="flex items-center gap-1.5">
			{htmlFor ? (
				<Label htmlFor={htmlFor}>{children}</Label>
			) : (
				<span id={id} className="text-sm leading-none font-medium">
					{children}
				</span>
			)}
			{help}
		</div>
	);
}
