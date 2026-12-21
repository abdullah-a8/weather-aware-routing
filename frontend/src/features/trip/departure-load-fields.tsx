import { type ReactNode, useState } from "react";
import { type Control, useController, useWatch } from "react-hook-form";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatPounds } from "@/lib/format";
import {
	departureWindow,
	MAX_GROSS_LB,
	type TripFormValues,
	type ValidTrip,
} from "./trip-schema";
import { WeightInput } from "./weight-input";

type DepartureLoadFieldsProps = {
	control: Control<TripFormValues, unknown, ValidTrip>;
};

/**
 * Departure Time and Load Weight side by side, with no labels on screen:
 * the Load says what it is in its placeholder and unit, and each explains
 * itself in a tooltip. Their errors sit under the row.
 */
export function DepartureLoadFields({ control }: DepartureLoadFieldsProps) {
	const departure = useController({ control, name: "departure_time" });
	const load = useController({ control, name: "load_weight_lb" });
	const tare = useWatch({ control, name: "tare_weight_lb" });
	const { earliest, latest } = departureWindow(new Date());
	const allowance =
		tare !== null && !Number.isNaN(tare) && tare < MAX_GROSS_LB
			? ` Up to ${formatPounds(MAX_GROSS_LB - tare)} lb with a ${formatPounds(tare)} lb tare.`
			: "";
	const loadHint = `Cargo only.${allowance} Heavier loads raise wind risk.`;
	const departureHint = "In the Origin's local time";

	return (
		<div className="flex flex-col gap-1.5">
			<div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
				<Hinted hint={departureHint}>
					<label htmlFor="departure_time" className="sr-only">
						Departure Time
					</label>
					<Input
						id="departure_time"
						type="datetime-local"
						step={60}
						min={earliest}
						max={latest}
						{...departure.field}
						aria-invalid={departure.fieldState.invalid || undefined}
						aria-describedby="departure_time-help departure_time-error"
						className="h-10 px-3 tabular-nums"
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
			</div>
			<FieldError
				id="departure_time-error"
				errors={[departure.fieldState.error]}
			/>
			<FieldError id="load_weight_lb-error" errors={[load.fieldState.error]} />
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
