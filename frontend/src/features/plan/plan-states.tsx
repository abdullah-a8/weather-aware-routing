import { Alert02Icon, MapPinOffIcon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/** The Plan panel's shape while it loads, so nothing jumps when it arrives. */
export function PlanPanelSkeleton() {
	return (
		<div
			aria-busy="true"
			className="flex flex-col gap-4 px-4 pt-2 pb-5 md:px-5 md:pt-5"
		>
			<output className="sr-only">Loading the Plan…</output>
			<div className="flex flex-col gap-2">
				<Skeleton className="h-6 w-3/4" />
				<Skeleton className="h-4 w-1/2" />
			</div>
			<Skeleton className="h-14 w-full rounded-lg" />
			<Skeleton className="h-24 w-full rounded-xl" />
			<div className="flex flex-col gap-3">
				{["a", "b", "c"].map((key) => (
					<div key={key} className="flex flex-col gap-3 rounded-xl border p-3">
						<div className="flex items-center justify-between">
							<Skeleton className="h-4 w-1/3" />
							<Skeleton className="h-4 w-16" />
						</div>
						<div className="grid grid-cols-3 gap-2">
							<Skeleton className="h-7" />
							<Skeleton className="h-7" />
							<Skeleton className="h-7" />
						</div>
						<Skeleton className="h-2.5 w-full rounded-full" />
					</div>
				))}
			</div>
		</div>
	);
}

function PanelMessage({
	icon,
	title,
	children,
	action,
}: {
	icon: ReactNode;
	title: string;
	children: ReactNode;
	action: ReactNode;
}) {
	return (
		<div className="flex flex-col items-start gap-3 px-4 pt-6 pb-5 md:px-5 md:pt-10">
			<span className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
				{icon}
			</span>
			<h1 className="text-xl font-semibold tracking-tight">{title}</h1>
			<p className="text-muted-foreground">{children}</p>
			{action}
		</div>
	);
}

export function PlanNotFound() {
	return (
		<PanelMessage
			icon={<Icon icon={MapPinOffIcon} size={20} />}
			title="Plan not found"
			action={
				<Link to="/" className={buttonVariants({ size: "sm" })}>
					Plan a trip
				</Link>
			}
		>
			No Plan has this link. Check that it was copied whole, or plan the trip
			again.
		</PanelMessage>
	);
}

export function PlanLoadError({ onRetry }: { onRetry: () => void }) {
	return (
		<PanelMessage
			icon={<Icon icon={Alert02Icon} size={20} />}
			title="Couldn't load this Plan"
			action={
				<div className="flex gap-2">
					<Button size="sm" onClick={onRetry}>
						Try again
					</Button>
					<Link
						to="/"
						className={buttonVariants({ variant: "ghost", size: "sm" })}
					>
						Plan a trip
					</Link>
				</div>
			}
		>
			The planner didn't answer. Check your connection, then try again.
		</PanelMessage>
	);
}
