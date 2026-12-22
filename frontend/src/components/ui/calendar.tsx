import {
	ArrowDown01Icon,
	ArrowLeft01Icon,
	ArrowRight01Icon,
} from "@hugeicons/core-free-icons";
import { cn } from "cn";
import { type ComponentProps, useEffect, useRef } from "react";
import { type DayButton, DayPicker } from "react-day-picker";
import { Icon } from "@/components/icon";
import { Button, buttonVariants } from "@/components/ui/button";

const CHEVRONS = {
	left: ArrowLeft01Icon,
	right: ArrowRight01Icon,
	up: ArrowDown01Icon,
	down: ArrowDown01Icon,
};

const NAV_BUTTON = cn(
	buttonVariants({ variant: "ghost" }),
	"size-(--cell-size) p-0 text-muted-foreground select-none aria-disabled:pointer-events-none aria-disabled:opacity-40",
);

/**
 * shadcn's Calendar (base-nova), kept to what a single day needs: one month
 * at a time, our icons and tokens. Dates are browser-local, as
 * react-day-picker's are.
 */
function Calendar({
	className,
	classNames,
	components,
	...props
}: ComponentProps<typeof DayPicker>) {
	return (
		<DayPicker
			className={cn(
				"[--cell-radius:var(--radius-md)] [--cell-size:--spacing(9)]",
				className,
			)}
			classNames={{
				months: "relative flex flex-col",
				month: "flex w-full flex-col gap-2",
				nav: "absolute inset-x-0 top-0 z-10 flex items-center justify-between",
				button_previous: NAV_BUTTON,
				button_next: NAV_BUTTON,
				month_caption:
					"flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)",
				caption_label: "text-sm font-semibold select-none",
				month_grid: "w-full border-collapse",
				weekdays: "flex",
				weekday:
					"min-w-(--cell-size) flex-1 text-xs font-normal text-muted-foreground select-none",
				week: "mt-0.5 flex w-full",
				day: "group/day flex h-(--cell-size) min-w-(--cell-size) flex-1 justify-center p-0 select-none",
				today: "font-semibold",
				outside: "text-muted-foreground",
				disabled: "text-muted-foreground opacity-40",
				hidden: "invisible",
				...classNames,
			}}
			components={{
				Root: ({ rootRef, ...rootProps }) => (
					<div data-slot="calendar" ref={rootRef} {...rootProps} />
				),
				Chevron: ({ orientation = "down", className }) => (
					<Icon icon={CHEVRONS[orientation]} className={className} />
				),
				DayButton: CalendarDayButton,
				...components,
			}}
			{...props}
		/>
	);
}

function CalendarDayButton({
	className,
	day: _day,
	modifiers,
	...props
}: ComponentProps<typeof DayButton>) {
	const ref = useRef<HTMLButtonElement>(null);
	// react-day-picker moves focus by marking the day focused.
	useEffect(() => {
		if (modifiers.focused) ref.current?.focus();
	}, [modifiers.focused]);

	return (
		<Button
			ref={ref}
			variant="ghost"
			size="icon"
			data-selected={modifiers.selected || undefined}
			className={cn(
				"size-(--cell-size) rounded-(--cell-radius) font-[inherit] tabular-nums disabled:opacity-100 group-data-today/day:not-focus-visible:border-foreground/25 data-selected:bg-primary data-selected:font-semibold data-selected:text-primary-foreground data-selected:hover:bg-primary/85",
				className,
			)}
			{...props}
		/>
	);
}

export { Calendar, CalendarDayButton };
