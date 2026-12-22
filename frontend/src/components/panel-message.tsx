import type { IconSvgElement } from "@hugeicons/react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Icon } from "@/components/icon";

/**
 * A short centred message in a panel, under the app's name: what happened,
 * what to do. `alert` has a screen reader say it at once.
 */
export function PanelMessage({
	icon,
	title,
	children,
	actions,
	alert = false,
}: {
	icon: IconSvgElement;
	title: string;
	children: string;
	actions: ReactNode;
	alert?: boolean;
}) {
	return (
		<div className="flex flex-col px-4 pt-1 pb-4 md:pt-4">
			<div className="flex items-center">
				<BrandMark wordmark />
			</div>
			<div
				role={alert ? "alert" : undefined}
				className="flex flex-col items-center gap-3 pt-2 text-center"
			>
				<span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
					<Icon icon={icon} size={20} />
				</span>
				<div className="flex flex-col gap-1">
					<h1 className="text-base font-semibold tracking-tight">{title}</h1>
					<p className="text-sm text-balance text-muted-foreground">
						{children}
					</p>
				</div>
				<div className="grid w-full auto-cols-fr grid-flow-col gap-2">
					{actions}
				</div>
			</div>
		</div>
	);
}
