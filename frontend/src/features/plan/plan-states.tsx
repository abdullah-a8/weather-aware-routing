import { Alert02Icon, MapPinOffIcon } from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Icon } from "@/components/icon";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * The Plan panel's shape while it loads (the summary row, then three compact
 * Route cards), so nothing jumps when it arrives.
 */
export function PlanPanelSkeleton() {
	return (
		<div
			aria-busy="true"
			className="flex flex-col gap-4 px-4 pt-1 pb-4 md:pt-4"
		>
			<output className="sr-only">Loading the Plan…</output>
			<div className="flex items-center gap-1">
				<BrandMark />
				<div className="flex min-w-0 flex-1 flex-col gap-1.5 px-1.5">
					<Skeleton className="h-4 w-4/5" />
					<Skeleton className="h-3 w-3/5" />
				</div>
				<Skeleton className="size-8 rounded-lg" />
				<Skeleton className="size-8 rounded-lg" />
			</div>
			<div className="flex flex-col gap-2">
				{["a", "b", "c"].map((key) => (
					<div
						key={key}
						data-skeleton="route-card"
						className="flex flex-col gap-2.5 rounded-xl bg-muted/40 p-3"
					>
						<div className="flex items-center justify-between">
							<Skeleton className="h-4 w-1/3" />
							<Skeleton className="h-4 w-16" />
						</div>
						<Skeleton className="h-6 w-28" />
						<Skeleton className="h-2 w-full rounded-full" />
					</div>
				))}
			</div>
		</div>
	);
}

/** A short centred message in the floating column: what happened, what to do. */
function PanelMessage({
	icon,
	title,
	children,
	actions,
}: {
	icon: IconSvgElement;
	title: string;
	children: string;
	actions: ReactNode;
}) {
	return (
		<div className="flex flex-col px-4 pt-1 pb-4 md:pt-4">
			<div className="flex items-center">
				<BrandMark wordmark />
			</div>
			<div className="flex flex-col items-center gap-3 pt-2 text-center">
				<span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
					<Icon icon={icon} size={20} />
				</span>
				<div className="flex flex-col gap-1">
					<h1 className="text-base font-semibold tracking-tight">{title}</h1>
					<p className="text-sm text-muted-foreground">{children}</p>
				</div>
				<div className="grid w-full auto-cols-fr grid-flow-col gap-2">
					{actions}
				</div>
			</div>
		</div>
	);
}

export function PlanNotFound() {
	return (
		<PanelMessage
			icon={MapPinOffIcon}
			title="Plan not found"
			actions={
				<Link to="/" className={buttonVariants({ className: "h-10" })}>
					Plan a trip
				</Link>
			}
		>
			Check the link, or plan the trip again.
		</PanelMessage>
	);
}

export function PlanLoadError({ onRetry }: { onRetry: () => void }) {
	return (
		<PanelMessage
			icon={Alert02Icon}
			title="Couldn't load this Plan"
			actions={
				<>
					<Button onClick={onRetry} className="h-10">
						Try again
					</Button>
					<Link
						to="/"
						className={buttonVariants({
							variant: "outline",
							className: "h-10",
						})}
					>
						Plan a trip
					</Link>
				</>
			}
		>
			Check your connection and try again.
		</PanelMessage>
	);
}
