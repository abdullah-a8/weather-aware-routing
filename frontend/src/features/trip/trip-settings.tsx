import { Settings02Icon } from "@hugeicons/core-free-icons";
import { useRef } from "react";
import { type Control, Controller, useWatch } from "react-hook-form";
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
import { usePopoverPlacement } from "./popover-placement";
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
	const intervalRef = useRef<HTMLDivElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const placement = usePopoverPlacement(button);

	return (
		<Popover open={open} onOpenChange={onOpenChange}>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<Button
									ref={button}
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
				{...placement}
				initialFocus={() => {
					if (focus === "keep") return false;
					if (focus === "tare") return tareRef.current;
					// Past the first name, whose tooltip would open at once.
					return intervalRef.current?.querySelector("[aria-pressed=true]");
				}}
				className="flex flex-col gap-4"
			>
				<PopoverTitle>{LABEL}</PopoverTitle>
				<Controller
					control={control}
					name="sampling_interval_mi"
					render={({ field }) => (
						<div className="flex flex-col gap-2">
							<SettingName
								id="sampling-label"
								helpId="sampling-help"
								help="Road distance between checkpoints"
							>
								Sampling interval
							</SettingName>
							<ToggleGroup
								ref={intervalRef}
								aria-labelledby="sampling-label"
								aria-describedby="sampling-help"
								spacing={0.5}
								value={[String(field.value)]}
								onValueChange={(values: string[]) => {
									const next = Number(values[0]);
									if (next) field.onChange(next);
								}}
								className="grid w-full grid-cols-3 bg-muted p-0.5 dark:bg-background"
							>
								{SAMPLING_INTERVALS.map((mi) => (
									<ToggleGroupItem
										key={mi}
										value={String(mi)}
										className="h-8 rounded-md text-muted-foreground tabular-nums hover:bg-transparent aria-pressed:bg-background aria-pressed:font-semibold aria-pressed:text-foreground aria-pressed:shadow-xs dark:aria-pressed:bg-foreground/15"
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
							<div className="flex items-center justify-between gap-3">
								<SettingName
									htmlFor="tare_weight_lb"
									helpId="tare_weight_lb-help"
									help="The empty truck and trailer"
								>
									Tare weight
								</SettingName>
								<div className="w-28">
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
								</div>
							</div>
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
							<SettingName
								htmlFor="hours_of_service"
								helpId="hours_of_service-help"
								help="Adds the 30-minute breaks and 10-hour rests federal limits require"
							>
								Hours of service
							</SettingName>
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
 * A setting's name, which explains itself in a tooltip on hover or keyboard
 * focus. Screen readers get the help as the control's description, through
 * the hidden copy.
 */
function SettingName({
	id,
	htmlFor,
	helpId,
	help,
	children,
}: {
	/** For a group the name labels by `aria-labelledby`. */
	id?: string;
	/** For a single control. */
	htmlFor?: string;
	helpId: string;
	help: string;
	children: string;
}) {
	return (
		<>
			<Tooltip>
				<TooltipTrigger
					render={
						<Label
							id={id}
							htmlFor={htmlFor}
							tabIndex={0}
							className="w-fit rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
						/>
					}
				>
					{children}
				</TooltipTrigger>
				<TooltipContent>{help}</TooltipContent>
			</Tooltip>
			<span id={helpId} hidden>
				{help}
			</span>
		</>
	);
}
