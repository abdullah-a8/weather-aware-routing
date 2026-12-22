import { Combobox } from "@base-ui/react/combobox";
import { Loading03Icon } from "@hugeicons/core-free-icons";
import {
	type ReactNode,
	type Ref,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { Place, PlaceSuggestion } from "@/api/types";
import { Icon } from "@/components/icon";
import { useTopBar } from "@/components/map-sheet";
import {
	type PlaceSuggestions,
	usePlaceSuggestions,
} from "@/hooks/use-place-suggestions";
import { cn } from "@/lib/utils";
import { underTopBar } from "./popover-placement";

type PlacePickerProps = {
	id: string;
	value: Place | null;
	onChange: (place: Place | null) => void;
	onBlur?: () => void;
	placeholder?: string;
	invalid?: boolean;
	"aria-describedby"?: string;
	inputRef?: Ref<HTMLInputElement>;
	/** Decorative glyph inside the input's left edge. */
	leading?: ReactNode;
	/** The input's, where it sits in a group's frame. */
	className?: string;
};

/**
 * Free-text US place search that only accepts a place chosen from the list:
 * editing the text after choosing drops the choice until a new one is picked.
 */
export function PlacePicker({
	id,
	value,
	onChange,
	onBlur,
	placeholder,
	invalid,
	"aria-describedby": describedBy,
	inputRef,
	leading,
	className,
}: PlacePickerProps) {
	const topBar = useTopBar();
	const [text, setText] = useState(value?.label ?? "");
	// The value we last reported; anything else arriving in `value` came from
	// outside (a prefilled Trip, the swap button) and replaces the text.
	const reported = useRef<Place | null>(value);
	useEffect(() => {
		if (value === reported.current) return;
		reported.current = value;
		setText(value?.label ?? "");
	}, [value]);

	const search = usePlaceSuggestions(value ? "" : text);
	const items = useMemo(
		() => withSelected(search.suggestions, value),
		[search.suggestions, value],
	);

	function report(place: Place | null) {
		reported.current = place;
		onChange(place);
	}

	const status = value ? null : statusMessage(search, text);

	return (
		<Combobox.Root<PlaceSuggestion>
			items={items}
			value={items.find((item) => samePlace(item, value)) ?? null}
			onValueChange={(item) => {
				const place = item
					? { label: item.label, lat: item.lat, lng: item.lng }
					: null;
				setText(place?.label ?? "");
				report(place);
			}}
			inputValue={text}
			onInputValueChange={(next, { reason }) => {
				// Closing the list with nothing chosen would wipe the typed text
				// (Enter or Escape while a search loads); keep it to search on.
				if (reason === "input-clear" && !value) return;
				setText(next);
				if (reason !== "item-press" && value && next !== value.label) {
					report(null);
				}
			}}
			itemToStringLabel={(item) => item.label}
			isItemEqualToValue={samePlace}
			filter={null}
		>
			<div className="relative">
				{leading && (
					<span
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 left-3 flex -translate-y-1/2"
					>
						{leading}
					</span>
				)}
				<Combobox.Input
					id={id}
					ref={inputRef}
					placeholder={placeholder}
					aria-invalid={invalid || undefined}
					aria-describedby={describedBy}
					onBlur={onBlur}
					autoComplete="off"
					spellCheck={false}
					data-leading={leading ? "" : undefined}
					className={cn(
						"block h-10 w-full min-w-0 rounded-lg border border-input bg-transparent pr-8 pl-3 text-base text-ellipsis transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-[leading]:pl-9 md:text-sm dark:bg-input/30",
						className,
					)}
				/>
				{search.isSearching && !value && (
					<Icon
						icon={Loading03Icon}
						className="absolute inset-y-0 right-2.5 my-auto animate-spin group-data-swap/places:right-11 text-muted-foreground"
					/>
				)}
			</div>
			<Combobox.Portal hidden={!status && items.length === 0}>
				<Combobox.Positioner
					anchor={
						topBar ? underTopBar(() => document.getElementById(id)) : undefined
					}
					sideOffset={topBar ? 6 : 4}
					align="start"
					className="isolate z-50 outline-none"
				>
					<Combobox.Popup
						aria-busy={search.isSearching || undefined}
						// Wider than a narrow field, so an address still reads.
						className="w-[max(var(--anchor-width),20rem)] max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-lg bg-popover text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 transition-[scale,opacity] duration-100 data-ending-style:opacity-0 data-starting-style:scale-98 data-starting-style:opacity-0"
					>
						<div className="max-h-[min(var(--available-height),18rem)] overflow-y-auto overscroll-contain p-1">
							<Combobox.Status>
								{status && (
									<div className="px-2 py-1.5 text-muted-foreground">
										{status}
									</div>
								)}
							</Combobox.Status>
							<Combobox.List>
								{(item: PlaceSuggestion) => (
									<Combobox.Item
										key={item.id}
										value={item}
										className="flex cursor-default items-baseline rounded-md px-2 py-1.5 outline-none select-none data-highlighted:bg-accent"
									>
										<PlaceLabel label={item.label} />
									</Combobox.Item>
								)}
							</Combobox.List>
						</div>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

function PlaceLabel({ label }: { label: string }) {
	const [head, ...rest] = label.split(",");
	return (
		<span className="truncate">
			<span className="font-medium">{head}</span>
			{rest.length > 0 && (
				<span className="text-muted-foreground">,{rest.join(",")}</span>
			)}
		</span>
	);
}

function statusMessage(search: PlaceSuggestions, text: string): string | null {
	if (text.trim() === "") return null;
	if (search.tooShort) return "Type 3+ characters";
	if (search.error) {
		return search.error.status === 429
			? "Too many searches — wait a moment"
			: "Place search unavailable";
	}
	if (search.suggestions.length > 0) return null;
	if (search.isSearching) return "Searching…";
	return `No US places match “${search.searchedFor}”`;
}

/** Keep the chosen place in the list so the combobox can still show it. */
function withSelected(
	suggestions: PlaceSuggestion[],
	value: Place | null,
): PlaceSuggestion[] {
	if (!value || suggestions.some((item) => samePlace(item, value))) {
		return suggestions;
	}
	return [
		...suggestions,
		{ id: `selected:${value.lat},${value.lng}`, ...value },
	];
}

function samePlace(a: Place | null, b: Place | null): boolean {
	return !!a && !!b && a.lat === b.lat && a.lng === b.lng;
}
