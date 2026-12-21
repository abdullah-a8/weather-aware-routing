import { cn } from "@/lib/utils";

/**
 * The Recommendation's mark: a small guide sign with the white inset border
 * of the brand mark. Green means go; with No Safe Route it turns plain grey
 * and reads "Fewest No Travel miles".
 */
export function RecommendedSign({
	noSafeRoute = false,
	className,
}: {
	noSafeRoute?: boolean;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"relative inline-flex h-5 shrink-0 items-center rounded-[5px] px-2 text-xs font-semibold whitespace-nowrap after:pointer-events-none after:absolute after:inset-[2px] after:rounded-[3px] after:border",
				noSafeRoute
					? "bg-foreground text-background after:border-background/70"
					: "bg-primary text-primary-foreground after:border-primary-foreground/70",
				className,
			)}
		>
			{noSafeRoute ? "Fewest No Travel miles" : "Recommended"}
		</span>
	);
}
