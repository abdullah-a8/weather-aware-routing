import { Calendar03Icon } from "@hugeicons/core-free-icons";
import { cn } from "cn";
import { type Ref, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useTopBar } from "@/components/map-sheet";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import { zonedDayKey } from "@/lib/time";
import {
	departureDays,
	departureLabel,
	departureProblem,
	fromCalendarDate,
	moveToDay,
	toCalendarDate,
} from "./departure-options";
import { isDepartureTime } from "./departure-time";
import { underTopBar } from "./popover-placement";

type DeparturePickerProps = {
	/** The trigger's id, for its `<label>`. */
	id: string;
	/** "YYYY-MM-DDTHH:MM" in the Origin's local time. */
	value: string;
	onChange: (value: string) => void;
	onBlur: () => void;
	/**
	 * The Origin's IANA zone when known (a Plan's Trip): days are named
	 * relative to its today, and times its clocks skip are refused.
	 */
	originZone?: string | null;
	ref?: Ref<HTMLButtonElement>;
	disabled?: boolean;
	"aria-invalid"?: boolean;
	"aria-describedby"?: string;
	className?: string;
};

/**
 * The Departure Time on a month calendar, holding the days the form accepts,
 * with the time under it. Picking a day keeps the popover open for the time
 * (the time stays where the day allows it); Enter in the time closes it.
 */
export function DeparturePicker({
	id,
	value,
	onChange,
	onBlur,
	originZone,
	ref,
	disabled,
	className,
	...aria
}: DeparturePickerProps) {
	const [open, setOpen] = useState(false);
	const popup = useRef<HTMLDivElement>(null);
	const topBar = useTopBar();
	const label = departureLabel(value, new Date(), originZone);

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<button
						type="button"
						id={id}
						ref={ref}
						// A select-only combobox: named by its label, its text the value.
						role="combobox"
						aria-haspopup="dialog"
						aria-expanded={open}
						disabled={disabled}
						onBlur={onBlur}
						onKeyDown={(event) => {
							if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
							event.preventDefault();
							setOpen(true);
						}}
						{...aria}
						className={cn(
							"flex h-10 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-transparent pr-2 pl-3 text-left text-base tabular-nums transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30",
							className,
						)}
					/>
				}
			>
				<Icon
					icon={Calendar03Icon}
					className="shrink-0 text-muted-foreground"
				/>
				<span className={cn("truncate", !label && "text-muted-foreground")}>
					{label || "Departs"}
				</span>
			</PopoverTrigger>
			<PopoverContent
				ref={popup}
				align="start"
				anchor={
					topBar ? underTopBar(() => document.getElementById(id)) : undefined
				}
				// The chosen day, not the month buttons before it.
				initialFocus={() =>
					popup.current?.querySelector<HTMLElement>("td [tabindex='0']") ?? true
				}
				className="w-auto p-3"
			>
				<PopoverTitle className="sr-only">Departure time</PopoverTitle>
				<DepartureDay value={value} zone={originZone} onChange={onChange} />
				<DepartureClock
					// A day picked fills a cleared time in again.
					key={value.slice(0, 10)}
					value={value}
					zone={originZone}
					onChange={onChange}
					onDone={() => setOpen(false)}
				/>
			</PopoverContent>
		</Popover>
	);
}

type PartProps = {
	value: string;
	zone?: string | null;
	onChange: (value: string) => void;
};

/** Never on screen: marks no day as today. */
const NO_DAY = new Date(0);

function DepartureDay({ value, zone, onChange }: PartProps) {
	const now = new Date();
	const { first, last } = departureDays(now);
	const chosen = value.slice(0, 10);
	const inWindow = chosen >= first && chosen <= last;
	return (
		<Calendar
			mode="single"
			required
			// The same height in every month, so its buttons never move away.
			fixedWeeks
			showOutsideDays
			defaultMonth={toCalendarDate(inWindow ? chosen : first)}
			startMonth={toCalendarDate(first)}
			endMonth={toCalendarDate(last)}
			// The browser's today may not be the Origin's, so none until its
			// zone is known.
			today={zone ? toCalendarDate(zonedDayKey(now, zone)) : NO_DAY}
			selected={chosen ? toCalendarDate(chosen) : undefined}
			disabled={(date) => {
				const day = fromCalendarDate(date);
				return day < first || day > last;
			}}
			onSelect={(date) =>
				onChange(moveToDay(value, fromCalendarDate(date), new Date(), zone))
			}
		/>
	);
}

/**
 * The time of day, typed or picked in the browser's own time field. It is
 * written as typed, never corrected: one the form refuses says why. While
 * the field is cleared, or half typed, the last time stands.
 */
function DepartureClock({
	value,
	zone,
	onChange,
	onDone,
}: PartProps & { onDone: () => void }) {
	const [cleared, setCleared] = useState(false);
	const problem = cleared
		? "Enter a time"
		: departureProblem(value, new Date(), zone);
	const set = isDepartureTime(value);
	const day = set ? value.slice(0, 10) : departureDays(new Date()).first;
	return (
		<div className="mt-2 flex flex-col gap-1.5 border-t pt-3">
			<div className="flex items-center gap-2.5">
				<Label htmlFor="departure_clock">Time</Label>
				<Input
					id="departure_clock"
					type="time"
					value={set && !cleared ? value.slice(11) : ""}
					onChange={(event) => {
						const typed = event.target.value;
						setCleared(!typed);
						if (typed) onChange(`${day}T${typed}`);
					}}
					onKeyDown={(event) => {
						if (event.key !== "Enter") return;
						event.preventDefault();
						onDone();
					}}
					aria-invalid={problem ? true : undefined}
					aria-describedby="departure_clock-help departure_clock-error"
					className="h-9 w-auto tabular-nums"
				/>
				<span
					id="departure_clock-help"
					className="ml-auto text-xs text-muted-foreground"
				>
					Origin's local time
				</span>
			</div>
			{/* Not an alert: the form's own error, under the trigger, is one. */}
			{problem && (
				<p id="departure_clock-error" className="text-destructive">
					{problem}
				</p>
			)}
		</div>
	);
}
