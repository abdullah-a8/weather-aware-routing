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
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { samePlace } from "@/lib/place";
import { DepartureLoadFields } from "./departure-load-fields";
import { DestinationGlyph, OriginGlyph } from "./place-glyphs";
import { PlacePicker } from "./place-picker";
import {
	createTripSchema,
	defaultTripValues,
	MAX_GROSS_LB,
	type TripFieldName,
	type TripFormValues,
	toCreatePlanRequest,
	type ValidTrip,
} from "./trip-schema";
import { type SettingsFocus, TripSettings } from "./trip-settings";

type TripFormProps = {
	onSubmit: (request: CreatePlanRequest) => void;
	/** A plan request is in flight: inputs stay readable but can't be changed. */
	pending?: boolean;
	onPlacesChange?: (origin: Place | null, destination: Place | null) => void;
	/** Shown in place of the submit button while set (the Plan's progress). */
	status?: ReactNode;
	/** An error the API reported against one field. */
	fieldError?: { field: TripFieldName; message: string } | null;
	/**
	 * Ready-made starting points, in the top row beside the settings. Gets the
	 * Sampling Interval and Hours of Service currently chosen in the form.
	 */
	presets?: (sampling: () => ScenarioPlanRequest) => ReactNode;
	/** A Trip to start from (e.g. the Plan the driver came back from). */
	prefill?: Partial<TripFormValues> | null;
	/**
	 * An Origin whose IANA zone is known (a Plan's): while it is the Origin
	 * chosen, the Departure Time is read in that zone.
	 */
	knownZone?: { origin: Place; zone: string } | null;
	/** Leads the card's top row (the brand mark). */
	brand?: ReactNode;
};

export function TripForm({
	onSubmit,
	pending = false,
	onPlacesChange,
	status,
	fieldError,
	presets,
	prefill,
	knownZone,
	brand,
}: TripFormProps) {
	// Read by the validation, which outlives any one render.
	const zoneRef = useRef<string | null>(null);
	const [resolver] = useState(() =>
		zodResolver(
			createTripSchema(
				() => new Date(),
				() => zoneRef.current,
			),
		),
	);
	const form = useForm<TripFormValues, unknown, ValidTrip>({
		resolver,
		// Checked when the driver leaves a field, then live as it changes.
		mode: "onTouched",
		defaultValues: defaultTripValues(new Date()),
	});
	const { control, setValue, getValues } = form;
	const [settings, setSettings] = useState<{
		open: boolean;
		focus: SettingsFocus;
	}>({ open: false, focus: "default" });

	const [origin, destination] = useWatch({
		control,
		name: ["origin", "destination"],
	});
	const originZone =
		knownZone && origin && samePlace(origin, knownZone.origin)
			? knownZone.zone
			: null;
	zoneRef.current = originZone;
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
		// The Tare field lives in the settings: open them, focused on it.
		if (fieldError.field === "tare_weight_lb")
			setSettings({ open: true, focus: "tare" });
		setError(
			fieldError.field,
			{ type: "server", message: fieldError.message },
			{ shouldFocus: true },
		);
	}, [fieldError, setError]);

	// Read while rendering, so the form tracks them and handlers see them change.
	const { isSubmitted, touchedFields } = form.formState;
	const revalidate = (name: "origin" | "destination") => ({
		shouldValidate: isSubmitted || !!touchedFields[name],
	});

	function swapPlaces() {
		const [from, to] = getValues(["origin", "destination"]);
		setValue("origin", to, revalidate("origin"));
		setValue("destination", from, revalidate("destination"));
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
			// The Tare Weight lives in the settings. Open them on its own problem,
			// focused on it when no field before it is wrong; and to show it
			// beside a Gross Weight over the limit, which is reported on the Load.
			const [load, tare] = getValues(["load_weight_lb", "tare_weight_lb"]);
			const overGross = (load ?? 0) + (tare ?? 0) > MAX_GROSS_LB;
			const onlyTare =
				!!errors.tare_weight_lb && Object.keys(errors).length === 1;
			if (errors.tare_weight_lb || overGross)
				setSettings({ open: true, focus: onlyTare ? "tare" : "keep" });
		},
	);

	return (
		<form noValidate onSubmit={submit} className="flex flex-col gap-3">
			<div className="flex items-center gap-1">
				{brand}
				<div className="ml-auto flex items-center gap-1">
					{presets?.(sampling)}
					<TripSettings
						control={control}
						open={settings.open}
						focus={settings.focus}
						onOpenChange={(open) => setSettings({ open, focus: "default" })}
						onTareChange={() => {
							// The Gross Weight limit is checked on the Load: a new Tare
							// can clear or raise it, once the Load is being checked.
							if (isSubmitted || touchedFields.load_weight_lb)
								void form.trigger("load_weight_lb");
						}}
						disabled={pending}
					/>
				</div>
			</div>

			<fieldset disabled={pending} className="flex min-w-0 flex-col gap-3">
				<legend className="sr-only">Trip</legend>
				<div className="flex items-center gap-2">
					<div className="flex min-w-0 flex-1 flex-col gap-2">
						<PlaceField
							control={control}
							name="origin"
							label="Origin"
							placeholder="From — city, address or ZIP"
							glyph={<OriginGlyph />}
						/>
						<PlaceField
							control={control}
							name="destination"
							label="Destination"
							placeholder="To — city, address or ZIP"
							glyph={<DestinationGlyph />}
						/>
					</div>
					<IconButton
						type="button"
						label="Swap Origin and Destination"
						onClick={swapPlaces}
						className="-mr-1 size-10 text-muted-foreground"
					>
						<Icon icon={ArrowUpDownIcon} />
					</IconButton>
				</div>

				<DepartureLoadFields control={control} originZone={originZone} />
			</fieldset>

			{/* Sticky so the primary action never scrolls out of reach. */}
			<div className="sticky bottom-0 z-10 -mx-4 -mb-4 bg-background px-4 pb-4">
				{status ?? (
					<Button
						type="submit"
						disabled={pending}
						// Keep focus in the field: leaving it would show its error first,
						// moving this button out from under the pointer before the click.
						onMouseDown={(event) => event.preventDefault()}
						className="h-10 w-full"
					>
						Plan routes
					</Button>
				)}
			</div>
		</form>
	);
}

type TripControl = Control<TripFormValues, unknown, ValidTrip>;

type PlaceFieldProps = {
	control: TripControl;
	name: "origin" | "destination";
	/** The accessible name; on screen the placeholder says it. */
	label: string;
	placeholder: string;
	glyph: ReactNode;
};

function PlaceField({
	control,
	name,
	label,
	placeholder,
	glyph,
}: PlaceFieldProps) {
	return (
		<Controller
			control={control}
			name={name}
			render={({ field, fieldState }) => (
				<Field
					data-invalid={fieldState.invalid || undefined}
					className="gap-1.5"
				>
					<FieldLabel htmlFor={name} className="sr-only">
						{label}
					</FieldLabel>
					<PlacePicker
						id={name}
						placeholder={placeholder}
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
