import { ArrowUpDownIcon } from "@hugeicons/core-free-icons";
import { type Control, useController } from "react-hook-form";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { FieldError } from "@/components/ui/field";
import { DestinationGlyph, OriginGlyph } from "./place-glyphs";
import { PlacePicker } from "./place-picker";
import type { TripFormValues, ValidTrip } from "./trip-schema";

type PlacesFieldProps = {
	control: Control<TripFormValues, unknown, ValidTrip>;
	onSwap: () => void;
};

/** In the group the frame is shared, so each place's own ring stays inside it. */
const IN_GROUP =
	"rounded-[calc(var(--radius-xl)-1px)] border-0 pr-12 focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-inset aria-invalid:ring-2 aria-invalid:ring-destructive/70 aria-invalid:ring-inset dark:bg-transparent";

/**
 * Origin and Destination as one group, From over To, with the swap on the
 * line between them. Nothing labels them on screen but their placeholders
 * and glyphs. Their errors sit under the group, each describing its place.
 */
export function PlacesField({ control, onSwap }: PlacesFieldProps) {
	const origin = useController({ control, name: "origin" });
	const destination = useController({ control, name: "destination" });
	return (
		<div className="flex flex-col gap-1">
			{/* biome-ignore lint/a11y/useSemanticElements: the Trip's fieldset is around it; this only names the pair */}
			<div
				role="group"
				aria-label="Places"
				data-swap=""
				className="group/places relative rounded-xl border border-input dark:bg-input/30"
			>
				<label htmlFor="origin" className="sr-only">
					Origin
				</label>
				<PlacePicker
					id="origin"
					placeholder="From — city, address or ZIP"
					inputRef={origin.field.ref}
					value={origin.field.value}
					onChange={origin.field.onChange}
					onBlur={origin.field.onBlur}
					leading={<OriginGlyph />}
					invalid={origin.fieldState.invalid}
					aria-describedby="origin-error"
					className={IN_GROUP}
				/>
				{/* The road from the one to the other. */}
				<span
					aria-hidden="true"
					className="absolute top-7.5 left-[1.0625rem] h-5.5 border-l-2 border-dotted border-muted-foreground/50"
				/>
				<div className="ml-9 h-px bg-border" />
				<span className="absolute top-1/2 right-2.5 z-10 flex -translate-y-1/2">
					<IconButton
						type="button"
						variant="outline"
						label="Swap Origin and Destination"
						onClick={onSwap}
						// Drawn small on the line, but as easy to hit as any button.
						className="relative size-7 rounded-full text-muted-foreground shadow-xs after:absolute after:-inset-1.5 dark:bg-background dark:hover:bg-accent"
					>
						<Icon icon={ArrowUpDownIcon} />
					</IconButton>
				</span>
				<label htmlFor="destination" className="sr-only">
					Destination
				</label>
				<PlacePicker
					id="destination"
					placeholder="To — city, address or ZIP"
					inputRef={destination.field.ref}
					value={destination.field.value}
					onChange={destination.field.onChange}
					onBlur={destination.field.onBlur}
					leading={<DestinationGlyph />}
					invalid={destination.fieldState.invalid}
					aria-describedby="destination-error"
					className={IN_GROUP}
				/>
			</div>
			<FieldError
				id="origin-error"
				errors={[origin.fieldState.error]}
				className="text-xs"
			/>
			<FieldError
				id="destination-error"
				errors={[destination.fieldState.error]}
				className="text-xs"
			/>
		</div>
	);
}
