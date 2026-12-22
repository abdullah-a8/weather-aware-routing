import { zodResolver } from "@hookform/resolvers/zod";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type {
	CreatePlanRequest,
	Place,
	ScenarioPlanRequest,
} from "@/api/types";
import { useTopBar } from "@/components/map-sheet";
import { Button } from "@/components/ui/button";
import { isPhone } from "@/hooks/use-phone";
import { samePlace } from "@/lib/place";
import { cn } from "@/lib/utils";
import { DepartureLoadFields } from "./departure-load-fields";
import { PlacesField } from "./places-field";
import {
	createTripSchema,
	defaultTripValues,
	isOverGross,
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
	 * Ready-made starting points, beside the settings. Gets the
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
	/** Leads the card's top row, or the bar (the brand mark). */
	brand?: ReactNode;
};

/**
 * The Trip's one form, as a card (a tablet's column, a phone's sheet) or, in
 * the top bar, on one line from left to right. Each part keeps its key, so
 * turning from one into the other loses nothing typed.
 */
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

	// The Departure Time is judged on the Origin's clock: another Origin can
	// clear its error, the API's too, or give it one.
	const { trigger, getFieldState } = form;
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs for a new Origin.
	useEffect(() => {
		const { isTouched, invalid } = getFieldState("departure_time");
		if (isTouched || invalid) void trigger("departure_time");
	}, [origin, trigger, getFieldState]);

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
			// On a phone they would open over the fields, so only for the Tare alone.
			const [load, tare] = getValues(["load_weight_lb", "tare_weight_lb"]);
			const onlyTare =
				!!errors.tare_weight_lb && Object.keys(errors).length === 1;
			if (
				onlyTare ||
				(!isPhone() && (errors.tare_weight_lb || isOverGross(load, tare)))
			)
				setSettings({ open: true, focus: onlyTare ? "tare" : "keep" });
		},
	);

	const topBar = useTopBar();
	const lead = (
		<div
			key="brand"
			className={cn("flex", topBar && "h-10 w-8 items-center justify-center")}
		>
			{brand}
		</div>
	);
	const tools = (
		<div
			key="tools"
			className={cn(
				"flex items-center",
				topBar ? "h-10 gap-0.5" : "ml-auto gap-1",
			)}
		>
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
	);
	const fields = (
		<fieldset
			key="fields"
			disabled={pending}
			className={cn(
				"flex min-w-0",
				topBar ? "flex-1 items-start gap-2" : "basis-full flex-col gap-3",
			)}
		>
			<legend className="sr-only">Trip</legend>
			<PlacesField control={control} onSwap={swapPlaces} />
			<DepartureLoadFields control={control} originZone={originZone} />
		</fieldset>
	);
	const action = (
		<div
			key="action"
			className={
				topBar
					? "w-38 shrink-0"
					: // Sticky so the primary action never scrolls out of reach.
						"sticky bottom-0 z-10 -mx-4 -mb-4 grow basis-full bg-background px-4 pb-4"
			}
		>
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
	);

	return (
		<form
			noValidate
			onSubmit={submit}
			className={
				topBar
					? "flex items-start gap-2 p-2"
					: "flex flex-wrap items-center gap-3 px-4 pt-1 pb-4 md:pt-4"
			}
		>
			{/* In the order they stand on screen, for the Tab key. */}
			{topBar ? [lead, fields, action, tools] : [lead, tools, fields, action]}
		</form>
	);
}
