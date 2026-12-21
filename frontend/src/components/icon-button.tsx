import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";

type IconButtonProps = Omit<
	ComponentProps<typeof Button>,
	"aria-label" | "title"
> & {
	/** What the button does: its accessible name and its tooltip. */
	label: string;
	/** Where the tooltip opens; above unless that would cover something. */
	side?: ComponentProps<typeof TooltipContent>["side"];
};

/**
 * A button that shows only an icon, so it names its action twice: to
 * assistive tech through `aria-label`, and on hover or focus in a tooltip.
 */
export function IconButton({
	label,
	side,
	variant = "ghost",
	size = "icon",
	...props
}: IconButtonProps) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button variant={variant} size={size} aria-label={label} {...props} />
				}
			/>
			<TooltipContent side={side}>{label}</TooltipContent>
		</Tooltip>
	);
}
