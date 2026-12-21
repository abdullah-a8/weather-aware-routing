import { cn } from "cn";
import {
	type KeyboardEvent,
	type MouseEvent,
	type Ref,
	useLayoutEffect,
	useRef,
} from "react";

export type ListOption = {
	value: string;
	label: string;
	/** The accessible name, when it says more than the label. */
	name?: string;
	disabled?: boolean;
};

type OptionListProps = {
	/** The listbox's accessible name. */
	label: string;
	options: ListOption[];
	selected: string | undefined;
	onPick: (value: string) => void;
	ref?: Ref<HTMLDivElement>;
	className?: string;
};

/**
 * A single-select listbox, one Tab stop: the selected option (or the first
 * allowed one) takes focus, the arrow keys, Home and End move it over the
 * allowed options, and Enter, Space or a click picks one. It opens with the
 * selected option in its middle and keeps it in view as the selection moves.
 */
export function OptionList({
	label,
	options,
	selected,
	onPick,
	ref,
	className,
}: OptionListProps) {
	const listRef = useRef<HTMLDivElement | null>(null);
	const centred = useRef(false);
	const allowed = options.filter((option) => !option.disabled);
	const tabStop =
		allowed.find((option) => option.value === selected) ?? allowed[0];

	useLayoutEffect(() => {
		const list = listRef.current;
		const option = selected && optionElement(list, selected);
		if (!list || !option) return;
		reveal(list, option, !centred.current);
		centred.current = true;
	}, [selected]);

	const optionAt = (target: EventTarget) =>
		allowed.find(
			(option) =>
				option.value ===
				(target as HTMLElement).closest<HTMLElement>("[role=option]")?.dataset
					.value,
		);

	function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		const current = optionAt(event.target);
		if (!current) return;
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			onPick(current.value);
			return;
		}
		const at = allowed.indexOf(current);
		const moves: Record<string, ListOption | undefined> = {
			ArrowDown: allowed[at + 1],
			ArrowUp: allowed[at - 1],
			Home: allowed[0],
			End: allowed.at(-1),
		};
		if (!(event.key in moves)) return;
		event.preventDefault();
		const target = moves[event.key];
		if (target) optionElement(listRef.current, target.value)?.focus();
	}

	function onClick(event: MouseEvent<HTMLDivElement>) {
		const option = optionAt(event.target);
		if (option) onPick(option.value);
	}

	return (
		<div
			ref={(node) => {
				listRef.current = node;
				if (typeof ref === "function") ref(node);
				else if (ref) ref.current = node;
			}}
			role="listbox"
			aria-label={label}
			tabIndex={-1}
			onKeyDown={onKeyDown}
			onClick={onClick}
			className={cn(
				"relative flex flex-col gap-px overflow-y-auto overscroll-contain outline-none",
				className,
			)}
		>
			{options.map((option) => (
				<div
					key={option.value}
					role="option"
					data-value={option.value}
					aria-selected={option.value === selected}
					aria-disabled={option.disabled || undefined}
					aria-label={option.name}
					tabIndex={option === tabStop ? 0 : -1}
					className="flex h-8 shrink-0 cursor-default items-center rounded-md px-2.5 text-sm whitespace-nowrap tabular-nums outline-none select-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset aria-disabled:pointer-events-none aria-disabled:text-muted-foreground/50 aria-selected:bg-foreground aria-selected:font-semibold aria-selected:text-background aria-selected:hover:bg-foreground/90"
				>
					{option.label}
				</div>
			))}
		</div>
	);
}

function optionElement(list: HTMLElement | null, value: string) {
	return list?.querySelector<HTMLElement>(
		`[data-value="${CSS.escape(value)}"]`,
	);
}

/**
 * Scrolls `list` (only it, never the page or the panel behind) to show
 * `option`: in its middle, on whole rows so two lists side by side stay level
 * row for row, or just into view.
 */
function reveal(list: HTMLElement, option: HTMLElement, centre: boolean) {
	const top = option.offsetTop;
	const bottom = top + option.offsetHeight;
	if (centre) {
		const first = list.firstElementChild as HTMLElement;
		const pitch =
			(first.nextElementSibling as HTMLElement | null)?.offsetTop ??
			first.offsetTop;
		const rowPitch = pitch - first.offsetTop;
		if (!rowPitch) return;
		const rowsAbove = Math.floor((list.clientHeight / rowPitch - 1) / 2);
		list.scrollTop = top - first.offsetTop - rowsAbove * rowPitch;
	} else if (top < list.scrollTop) {
		list.scrollTop = top;
	} else if (bottom > list.scrollTop + list.clientHeight) {
		list.scrollTop = bottom - list.clientHeight;
	}
}
