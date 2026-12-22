import { type ComponentProps, useLayoutEffect, useRef, useState } from "react";
import { formatPounds } from "@/lib/format";
import { cn } from "@/lib/utils";

const MAX_DIGITS = 6;

type WeightInputProps = Omit<
	ComponentProps<"input">,
	"value" | "onChange" | "type"
> & {
	value: number | null;
	onChange: (lb: number | null) => void;
};

/**
 * Whole pounds, shown with thousands separators as you type. The caret keeps
 * its place among the digits when separators appear or move. Anything but
 * digits, separators and spaces is kept as typed and reported as NaN.
 */
export function WeightInput({
	value,
	onChange,
	className,
	ref,
	...props
}: WeightInputProps) {
	const inputRef = useRef<HTMLInputElement | null>(null);
	const digitsAfterCaret = useRef<number | null>(null);
	// What was typed when it is not whole pounds (the value is then NaN).
	const [text, setText] = useState("");

	useLayoutEffect(() => {
		const input = inputRef.current;
		if (!input || digitsAfterCaret.current === null) return;
		let position = input.value.length;
		let digits = 0;
		while (position > 0 && digits < digitsAfterCaret.current) {
			position -= 1;
			if (/\d/.test(input.value[position])) digits += 1;
		}
		input.setSelectionRange(position, position);
		digitsAfterCaret.current = null;
	});

	return (
		<div className="relative">
			<input
				{...props}
				ref={(node) => {
					inputRef.current = node;
					if (typeof ref === "function") ref(node);
					else if (ref) ref.current = node;
				}}
				type="text"
				inputMode="numeric"
				autoComplete="off"
				value={
					value === null ? "" : Number.isNaN(value) ? text : formatPounds(value)
				}
				onChange={(event) => {
					const raw = event.target.value;
					// Only separators and spaces go; anything else stays, as NaN.
					const digits = raw.replace(/[,\s]/g, "");
					if (!/^\d*$/.test(digits)) {
						setText(raw);
						onChange(Number.NaN);
						return;
					}
					const caret = event.target.selectionStart ?? raw.length;
					digitsAfterCaret.current = raw.slice(caret).replace(/\D/g, "").length;
					const kept = digits.slice(0, MAX_DIGITS);
					onChange(kept === "" ? null : Number(kept));
				}}
				className={cn(
					"h-9 w-full min-w-0 rounded-lg border border-input bg-transparent pr-6.5 pl-2.5 text-base tabular-nums transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50 placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30",
					className,
				)}
			/>
			<span
				aria-hidden="true"
				className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground"
			>
				lb
			</span>
		</div>
	);
}
