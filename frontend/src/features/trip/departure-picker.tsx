import { Calendar03Icon } from "@hugeicons/core-free-icons";
import { cn } from "cn";
import { type Ref, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useBesideCard } from "./beside-card";
import {
	type DepartureDay,
	departureDays,
	departureLabel,
	departureTimes,
	moveToDay,
} from "./departure-options";
import { OptionList } from "./option-list";

type DeparturePickerProps = {
	/** The trigger's id, for its `<label>`. */
	id: string;
	/** "YYYY-MM-DDTHH:MM" in the Origin's local time. */
	value: string;
	onChange: (value: string) => void;
	onBlur: () => void;
	/**
	 * The Origin's IANA zone when known (a Plan's Trip): days are named
	 * relative to its today, and times its clocks skip are disabled.
	 */
	originZone?: string | null;
	ref?: Ref<HTMLButtonElement>;
	disabled?: boolean;
	"aria-invalid"?: boolean;
	"aria-describedby"?: string;
	className?: string;
};

/**
 * The Departure Time as a day and a quarter hour, picked from two lists that
 * hold exactly the window the form accepts. Picking a day keeps the popover
 * open for the time (the time stays where the day allows it); picking a time
 * closes it, so changing just the time is two clicks.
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
	const daysRef = useRef<HTMLDivElement | null>(null);
	const now = new Date();
	const label = departureLabel(value, now, originZone);
	const besideCard = useBesideCard();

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
							"flex h-10 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-transparent px-3 text-left text-base tabular-nums transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30",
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
				{...besideCard}
				initialFocus={() =>
					daysRef.current?.querySelector<HTMLElement>("[tabindex='0']") ?? true
				}
				className="flex w-auto flex-col gap-2 overflow-hidden p-2"
			>
				<div className="flex flex-col gap-0.5 px-2.5 pt-2">
					<PopoverTitle>Departure time</PopoverTitle>
					<p className="text-xs text-muted-foreground">
						In the Origin's local time
					</p>
				</div>
				<DepartureLists
					value={value}
					now={now}
					zone={originZone}
					daysRef={daysRef}
					onPickDay={(date) =>
						onChange(moveToDay(value, date, now, originZone))
					}
					onPickTime={(time) => {
						onChange(time);
						setOpen(false);
					}}
				/>
			</PopoverContent>
		</Popover>
	);
}

type DepartureListsProps = {
	value: string;
	now: Date;
	zone?: string | null;
	daysRef: Ref<HTMLDivElement>;
	onPickDay: (date: string) => void;
	onPickTime: (value: string) => void;
};

function DepartureLists({
	value,
	now,
	zone,
	daysRef,
	onPickDay,
	onPickTime,
}: DepartureListsProps) {
	const days = departureDays(now, zone);
	const date = shownDay(value, days);
	const times = departureTimes(date, now, value, zone);
	return (
		// Shrinks with the room the popup has (a phone's, over the sheet or
		// the map above it), so only the lists scroll, never the popup.
		<div className="grid min-h-0 flex-1 grid-cols-[8rem_6.5rem] grid-rows-[minmax(0,1fr)] gap-1">
			<OptionList
				ref={daysRef}
				label="Day"
				options={days.map((day) => ({
					value: day.date,
					label: day.label,
					name: day.name,
				}))}
				selected={value.slice(0, 10)}
				onPick={onPickDay}
				className="h-full max-h-64"
			/>
			<OptionList
				label="Time"
				options={times}
				selected={value}
				onPick={onPickTime}
				className="h-full max-h-64"
			/>
		</div>
	);
}

/** The day whose times to list: the value's, else the window's end nearest it. */
function shownDay(value: string, days: DepartureDay[]): string {
	const date = value.slice(0, 10);
	const first = days[0].date;
	const last = days[days.length - 1].date;
	if (date < first || !date) return first;
	return date > last ? last : date;
}
