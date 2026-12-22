import { ArrowUpDownIcon } from "@hugeicons/core-free-icons";
import { type Control, useController } from "react-hook-form";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { useTopBar } from "@/components/map-sheet";
import { FieldError } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { DestinationGlyph, OriginGlyph } from "./place-glyphs";
import { PlacePicker } from "./place-picker";
import type { TripFormValues, ValidTrip } from "./trip-schema";

type PlacesFieldProps = {
	control: Control<TripFormValues, unknown, ValidTrip>;
	onSwap: () => void;
};

/** In the group the frame is shared, so each place's own ring stays inside it. */
const IN_GROUP =
	"border-0 focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-inset aria-invalid:ring-2 aria-invalid:ring-destructive/70 aria-invalid:ring-inset dark:bg-transparent";

/** Its outline and room for the swap, which overlaps the card's inputs. */
const IN_CARD = "rounded-[calc(var(--radius-xl)-1px)] pr-12";
const IN_BAR = "h-9.5 rounded-[calc(var(--radius-lg)-1px)] pr-2.5";

/**
 * Origin and Destination as one group with the swap on the line between them:
 * From over To, or side by side in the top bar. Nothing labels them on screen but their placeholders
 * and glyphs. Their errors sit under the group, or each under its own place in the bar.
 */
export function PlacesField({ control, onSwap }: PlacesFieldProps) {
	const origin = useController({ control, name: "origin" });
	const destination = useController({ control, name: "destination" });
	const topBar = useTopBar();
	const input = cn(IN_GROUP, topBar ? IN_BAR : IN_CARD);
	return (
		<div className={cn("flex flex-col gap-1", topBar && "min-w-0 flex-1")}>
			{/* biome-ignore lint/a11y/useSemanticElements: the Trip's fieldset is around it; this only names the pair */}
			<div
				role="group"
				aria-label="Places"
				data-swap={topBar ? undefined : ""}
				className={cn(
					"group/places relative border border-input has-[input:disabled]:border-input/50 dark:bg-input/30",
					topBar ? "flex rounded-lg" : "rounded-xl",
				)}
			>
				<label htmlFor="origin" className="sr-only">
					Origin
				</label>
				<div className={cn(topBar && "min-w-0 flex-1 pr-3.5")}>
					<PlacePicker
						id="origin"
						placeholder={
							topBar ? "From — city or ZIP" : "From — city, address or ZIP"
						}
						inputRef={origin.field.ref}
						value={origin.field.value}
						onChange={origin.field.onChange}
						onBlur={origin.field.onBlur}
						leading={<OriginGlyph />}
						invalid={origin.fieldState.invalid}
						aria-describedby="origin-error"
						className={input}
					/>
				</div>
				{/* The road from the one to the other. */}
				{!topBar && (
					<span
						aria-hidden="true"
						className="absolute top-7.5 left-[1.0625rem] h-5.5 border-l-2 border-dotted border-muted-foreground/50"
					/>
				)}
				<div className={cn("bg-border", topBar ? "w-px" : "ml-9 h-px")} />
				<span
					className={cn(
						"absolute top-1/2 z-10 flex -translate-y-1/2",
						topBar ? "left-1/2 -translate-x-1/2" : "right-2.5",
					)}
				>
					<IconButton
						type="button"
						variant="outline"
						label="Swap Origin and Destination"
						onClick={onSwap}
						// Drawn small on the line, but as easy to hit as any button.
						className="relative size-7 rounded-full text-muted-foreground shadow-xs after:absolute after:-inset-1.5 dark:bg-background dark:hover:bg-accent"
					>
						<Icon
							icon={ArrowUpDownIcon}
							className={cn(topBar && "rotate-90")}
						/>
					</IconButton>
				</span>
				<label htmlFor="destination" className="sr-only">
					Destination
				</label>
				<div className={cn(topBar && "min-w-0 flex-1 pl-3.5")}>
					<PlacePicker
						id="destination"
						placeholder={
							topBar ? "To — city or ZIP" : "To — city, address or ZIP"
						}
						inputRef={destination.field.ref}
						value={destination.field.value}
						onChange={destination.field.onChange}
						onBlur={destination.field.onBlur}
						leading={<DestinationGlyph />}
						invalid={destination.fieldState.invalid}
						aria-describedby="destination-error"
						className={input}
					/>
				</div>
			</div>
			<div
				className={
					topBar ? "grid grid-cols-2 gap-x-7 empty:hidden" : "contents"
				}
			>
				<FieldError
					id="origin-error"
					errors={[origin.fieldState.error]}
					className="text-xs"
				/>
				<FieldError
					id="destination-error"
					errors={[destination.fieldState.error]}
					className={cn("text-xs", topBar && "col-start-2")}
				/>
			</div>
		</div>
	);
}
