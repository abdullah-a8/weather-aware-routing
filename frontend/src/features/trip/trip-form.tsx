import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowUpDownIcon } from "@hugeicons/core-free-icons";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Control, Controller, useForm, useWatch } from "react-hook-form";
import type {
	CreatePlanRequest,
	Place,
	ScenarioPlanRequest,
} from "@/api/types";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
	Field,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatPounds } from "@/lib/format";
import { AdvancedFields } from "./advanced-fields";
import { nextFullHourIn } from "./departure-time";
import { DestinationGlyph, OriginGlyph } from "./place-glyphs";
import { PlacePicker } from "./place-picker";
import { SampleTripList } from "./sample-trip-list";
import type { SampleTrip } from "./sample-trips";
import {
	createTripSchema,
	defaultTripValues,
	departureWindow,
	MAX_GROSS_LB,
	SAMPLING_INTERVALS,
	type TripFieldName,
	type TripFormValues,
	toCreatePlanRequest,
	type ValidTrip,
} from "./trip-schema";
import { WeightInput } from "./weight-input";

const tripSchema = createTripSchema();

type TripFormProps = {
	onSubmit: (request: CreatePlanRequest) => void;
	/** A plan request is in flight: inputs stay readable but can't be changed. */
	pending?: boolean;
	onPlacesChange?: (origin: Place | null, destination: Place | null) => void;
	/** Rendered between the fields and the submit button (progress, errors). */
	status?: ReactNode;
	/** An error the API reported against one field. */
	fieldError?: { field: TripFieldName; message: string } | null;
	/**
	 * Rendered after the Sample Trips: other ready-made starting points. Gets
	 * the Sampling Interval and Hours of Service currently chosen in the form.
	 */
	presets?: (sampling: () => ScenarioPlanRequest) => ReactNode;
	/** A Trip to start from (e.g. the Plan the driver came back from). */
	prefill?: Partial<TripFormValues> | null;
};

export function TripForm({
	onSubmit,
	pending = false,
	onPlacesChange,
	status,
	fieldError,
	presets,
	prefill,
}: TripFormProps) {
	const form = useForm<TripFormValues, unknown, ValidTrip>({
		resolver: zodResolver(tripSchema),
		defaultValues: defaultTripValues(new Date()),
	});
	const { control, setValue, getValues } = form;
	const [advancedOpen, setAdvancedOpen] = useState(false);

	const [origin, destination] = useWatch({
		control,
		name: ["origin", "destination"],
	});
	const placesChanged = useRef(onPlacesChange);
	placesChanged.current = onPlacesChange;
	useEffect(() => {
		placesChanged.current?.(origin, destination);
	}, [origin, destination]);

	const { reset } = form;
	useEffect(() => {
		if (prefill) reset({ ...defaultTripValues(new Date()), ...prefill });
	}, [prefill, reset]);

	const { setError } = form;
	useEffect(() => {
		if (!fieldError) return;
		if (fieldError.field === "tare_weight_lb") setAdvancedOpen(true);
		setError(
			fieldError.field,
			{ type: "server", message: fieldError.message },
			{ shouldFocus: true },
		);
	}, [fieldError, setError]);

	// Read while rendering, so the form tracks it and handlers see it change.
	const { isSubmitted } = form.formState;
	const revalidate = () => ({ shouldValidate: isSubmitted });

	function fillSampleTrip(trip: SampleTrip) {
		setValue("origin", trip.origin);
		setValue("destination", trip.destination);
		setValue("load_weight_lb", trip.load_weight_lb);
		// The Origin's zone is known here: depart at its next full hour, unless
		// the driver already chose a time.
		if (!form.getFieldState("departure_time").isDirty) {
			setValue(
				"departure_time",
				nextFullHourIn(new Date(), trip.origin_time_zone),
			);
		}
		// Once all are filled, so no error of the failed submit is left behind.
		if (isSubmitted) {
			void form.trigger([
				"origin",
				"destination",
				"load_weight_lb",
				"departure_time",
			]);
		}
	}

	function swapPlaces() {
		const [from, to] = getValues(["origin", "destination"]);
		setValue("origin", to, revalidate());
		setValue("destination", from, revalidate());
	}

	const sampling = (): ScenarioPlanRequest => {
		const [interval, hours] = getValues([
			"sampling_interval_mi",
			"hours_of_service",
		]);
		return { sampling_interval_mi: interval, hours_of_service: hours };
	};

	const submit = form.handleSubmit(
		(trip) => onSubmit(toCreatePlanRequest(trip)),
		(errors) => {
			// A Gross Weight over the limit is reported on the Load Weight, but the
			// Tare Weight behind it lives under Advanced: show it too.
			const [load, tare] = getValues(["load_weight_lb", "tare_weight_lb"]);
			const overGross = (load ?? 0) + (tare ?? 0) > MAX_GROSS_LB;
			if (errors.tare_weight_lb || overGross) setAdvancedOpen(true);
		},
	);

	return (
		<form noValidate onSubmit={submit} className="flex flex-col gap-6">
			<SampleTripList onPick={fillSampleTrip} disabled={pending} />
			{presets?.(sampling)}

			<fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
				<legend className="sr-only">Trip</legend>
				<div className="flex items-center gap-2">
					<div className="flex min-w-0 flex-1 flex-col gap-3">
						<PlaceField
							control={control}
							name="origin"
							label="Origin"
							glyph={<OriginGlyph />}
						/>
						<PlaceField
							control={control}
							name="destination"
							label="Destination"
							glyph={<DestinationGlyph />}
						/>
					</div>
					<Button
						type="button"
						variant="ghost"
						size="icon"
						onClick={swapPlaces}
						aria-label="Swap Origin and Destination"
						title="Swap Origin and Destination"
						className="mt-6 text-muted-foreground"
					>
						<Icon icon={ArrowUpDownIcon} />
					</Button>
				</div>

				<DepartureField control={control} />

				<LoadWeightField control={control} />

				<Controller
					control={control}
					name="sampling_interval_mi"
					render={({ field }) => (
						<Field>
							<FieldLabel id="sampling-label">Sampling Interval</FieldLabel>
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
							<FieldDescription id="sampling-help">
								Road distance between Checkpoints.
							</FieldDescription>
						</Field>
					)}
				/>

				<AdvancedFields
					control={control}
					open={advancedOpen}
					onOpenChange={setAdvancedOpen}
				/>
			</fieldset>

			{/* Sticky so the primary action never scrolls out of reach. */}
			<div className="sticky bottom-0 z-10 -mx-5 flex flex-col gap-3 border-t bg-background/95 px-5 py-3 backdrop-blur-sm">
				{status}
				<Button
					type="submit"
					size="lg"
					disabled={pending}
					// A guide sign: green plate, inset white border.
					className="relative h-11 text-[0.9375rem] font-semibold tracking-wide after:pointer-events-none after:absolute after:inset-[3px] after:rounded-[calc(var(--radius)-2px)] after:border after:border-primary-foreground/75"
				>
					Plan routes
				</Button>
			</div>
		</form>
	);
}

type TripControl = Control<TripFormValues, unknown, ValidTrip>;

type PlaceFieldProps = {
	control: TripControl;
	name: "origin" | "destination";
	label: string;
	glyph: ReactNode;
};

function PlaceField({ control, name, label, glyph }: PlaceFieldProps) {
	return (
		<Controller
			control={control}
			name={name}
			render={({ field, fieldState }) => (
				<Field data-invalid={fieldState.invalid || undefined}>
					<FieldLabel htmlFor={name}>{label}</FieldLabel>
					<PlacePicker
						id={name}
						inputRef={field.ref}
						value={field.value}
						onChange={field.onChange}
						onBlur={field.onBlur}
						leading={glyph}
						invalid={fieldState.invalid}
						aria-describedby={`${name}-error`}
					/>
					<FieldError id={`${name}-error`} errors={[fieldState.error]} />
				</Field>
			)}
		/>
	);
}

function LoadWeightField({ control }: { control: TripControl }) {
	const tare = useWatch({ control, name: "tare_weight_lb" });
	const allowance =
		tare !== null && tare < MAX_GROSS_LB
			? ` Up to ${formatPounds(MAX_GROSS_LB - tare)} lb with the ${formatPounds(tare)} lb Tare Weight.`
			: "";
	return (
		<Controller
			control={control}
			name="load_weight_lb"
			render={({ field, fieldState }) => (
				<Field data-invalid={fieldState.invalid || undefined}>
					<FieldLabel htmlFor="load_weight_lb">Load Weight</FieldLabel>
					<WeightInput
						id="load_weight_lb"
						ref={field.ref}
						value={field.value}
						onChange={field.onChange}
						onBlur={field.onBlur}
						placeholder="e.g. 42,000"
						aria-invalid={fieldState.invalid || undefined}
						aria-describedby="load_weight_lb-help load_weight_lb-error"
					/>
					<FieldDescription id="load_weight_lb-help">
						The cargo alone.{allowance} Heavier loads raise the wind Risk Level.
					</FieldDescription>
					<FieldError id="load_weight_lb-error" errors={[fieldState.error]} />
				</Field>
			)}
		/>
	);
}

function DepartureField({ control }: { control: TripControl }) {
	const { earliest, latest } = departureWindow(new Date());
	return (
		<Controller
			control={control}
			name="departure_time"
			render={({ field, fieldState }) => (
				<Field data-invalid={fieldState.invalid || undefined}>
					<FieldLabel htmlFor="departure_time">Departure Time</FieldLabel>
					<Input
						id="departure_time"
						type="datetime-local"
						step={60}
						min={earliest}
						max={latest}
						{...field}
						aria-invalid={fieldState.invalid || undefined}
						aria-describedby="departure_time-help departure_time-error"
						className="h-9 tabular-nums"
					/>
					<FieldDescription id="departure_time-help">
						In the Origin's local time.
					</FieldDescription>
					<FieldError id="departure_time-error" errors={[fieldState.error]} />
				</Field>
			)}
		/>
	);
}
