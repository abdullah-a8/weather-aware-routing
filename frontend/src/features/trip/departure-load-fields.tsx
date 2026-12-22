import { type ReactNode, useState } from "react";
import { type Control, useController, useWatch } from "react-hook-form";
import { useTopBar } from "@/components/map-sheet";
import { FieldError } from "@/components/ui/field";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatPounds } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DeparturePicker } from "./departure-picker";
import {
	isOverGross,
	MAX_GROSS_LB,
	type TripFormValues,
	type ValidTrip,
} from "./trip-schema";
import { WeightInput } from "./weight-input";

type DepartureLoadFieldsProps = {
	control: Control<TripFormValues, unknown, ValidTrip>;
	/** The Origin's IANA zone, when known. */
	originZone?: string | null;
};

/**
 * Departure Time and Load Weight side by side, with no labels on screen:
 * the Departure Time reads as a day and time, the Load says what it is in its
 * placeholder and unit, and each explains itself in a tooltip. Each error sits
 * under its own field; a Gross Weight over the limit, which the Tare Weight
 * shares in, spans both.
 */
export function DepartureLoadFields({
	control,
	originZone,
}: DepartureLoadFieldsProps) {
	const departure = useController({ control, name: "departure_time" });
	const load = useController({ control, name: "load_weight_lb" });
	const tare = useWatch({ control, name: "tare_weight_lb" });
	const allowance =
		tare !== null && !Number.isNaN(tare) && tare < MAX_GROSS_LB
			? ` Up to ${formatPounds(MAX_GROSS_LB - tare)} lb with a ${formatPounds(tare)} lb tare.`
			: "";
	const loadHint = `Cargo only.${allowance} Heavier loads raise wind risk.`;
	const topBar = useTopBar();
	const departureHint = "In the Origin's local time";

	return (
		<div
			className={cn(
				"grid items-start gap-x-2 gap-y-1",
				topBar
					? "shrink-0 grid-cols-[12.5rem_6.5rem]"
					: "grid-cols-[minmax(0,1fr)_6.5rem]",
			)}
		>
			<Hinted hint={departureHint}>
				<label htmlFor="departure_time" className="sr-only">
					Departure Time
				</label>
				<DeparturePicker
					id="departure_time"
					{...departure.field}
					originZone={originZone}
					aria-invalid={departure.fieldState.invalid || undefined}
					aria-describedby="departure_time-help departure_time-error"
				/>
				<span id="departure_time-help" className="sr-only">
					{departureHint}
				</span>
			</Hinted>
			<Hinted hint={loadHint}>
				<label htmlFor="load_weight_lb" className="sr-only">
					Load Weight
				</label>
				<WeightInput
					id="load_weight_lb"
					ref={load.field.ref}
					value={load.field.value}
					onChange={load.field.onChange}
					onBlur={load.field.onBlur}
					disabled={load.field.disabled}
					placeholder="Load"
					aria-invalid={load.fieldState.invalid || undefined}
					aria-describedby="load_weight_lb-help load_weight_lb-error"
					className="h-10"
				/>
				<span id="load_weight_lb-help" className="sr-only">
					{loadHint}
				</span>
			</Hinted>
			<FieldError
				id="departure_time-error"
				errors={[departure.fieldState.error]}
				className="col-start-1 text-xs"
			/>
			<FieldError
				id="load_weight_lb-error"
				errors={[load.fieldState.error]}
				className={cn(
					"text-xs",
					isOverGross(load.field.value, tare)
						? // In the bar, short of the settings, which open beside it.
							cn("col-span-2", topBar && "max-w-60")
						: "col-start-2 row-start-2",
				)}
			/>
		</div>
	);
}

/**
 * Shows `hint` in a tooltip while the field inside is pointed at. Not on
 * focus: it would cover the field above while the driver types (screen
 * readers get the hint as the field's description instead).
 */
function Hinted({ hint, children }: { hint: string; children: ReactNode }) {
	const [open, setOpen] = useState(false);
	return (
		<Tooltip
			open={open}
			onOpenChange={(next, { reason }) => {
				if (next && reason === "trigger-focus") return;
				setOpen(next);
			}}
			disableHoverablePopup
		>
			<TooltipTrigger render={<div className="min-w-0" />}>
				{children}
			</TooltipTrigger>
			<TooltipContent>{hint}</TooltipContent>
		</Tooltip>
	);
}
