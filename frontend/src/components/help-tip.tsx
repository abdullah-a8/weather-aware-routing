import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";

type HelpTipProps = {
	/** Id of the hidden copy of the help, for the control's `aria-describedby`. */
	id: string;
	/** What the help is about, in sentence case, e.g. "tare weight". */
	topic: string;
	children: ReactNode;
};

/**
 * A field's help, out of the way: a small ⓘ beside its label that shows it in
 * a tooltip on hover or focus. Screen readers get it as the control's
 * description through the hidden copy.
 */
export function HelpTip({ id, topic, children }: HelpTipProps) {
	return (
		<>
			<Tooltip>
				<TooltipTrigger
					render={
						<button
							type="button"
							aria-label={`About ${topic}`}
							className="-m-0.5 inline-flex rounded-full p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
						/>
					}
				>
					<Icon icon={InformationCircleIcon} />
				</TooltipTrigger>
				<TooltipContent>{children}</TooltipContent>
			</Tooltip>
			<span id={id} className="sr-only">
				{children}
			</span>
		</>
	);
}
