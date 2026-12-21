import { cn } from "@/lib/utils";

/** Origin is a ring and Destination a solid square, in the form and on the map alike. */
export function OriginGlyph({ className }: { className?: string }) {
	return (
		<span
			className={cn(
				"block size-3 rounded-full border-[2.5px] border-foreground bg-background",
				className,
			)}
		/>
	);
}

export function DestinationGlyph({ className }: { className?: string }) {
	return (
		<span
			className={cn("block size-3 rounded-[2px] bg-foreground", className)}
		/>
	);
}
