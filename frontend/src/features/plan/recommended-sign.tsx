import { cn } from "@/lib/utils";

/**
 * The Recommendation's mark: a small green guide sign with the white inset
 * border of the brand mark and the "Plan routes" button.
 */
export function RecommendedSign({
	children = "Recommended",
	className,
}: {
	children?: React.ReactNode;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"relative inline-flex h-5 items-center rounded-[5px] bg-primary px-2 text-xs font-semibold text-primary-foreground after:pointer-events-none after:absolute after:inset-[2px] after:rounded-[3px] after:border after:border-primary-foreground/70",
				className,
			)}
		>
			{children}
		</span>
	);
}
