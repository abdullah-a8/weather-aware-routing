import { HugeiconsIcon, type HugeiconsIconProps } from "@hugeicons/react";
import { cn } from "cn";

type IconProps = Omit<HugeiconsIconProps, "size" | "strokeWidth"> & {
	/** 16 px inline and in buttons, 20 px where an icon stands alone. */
	size?: 16 | 20;
};

/**
 * A Hugeicons glyph at one of the app's two sizes and its one stroke width.
 * Decorative: the button or text beside it carries the meaning. The size
 * class matches the size, so a button's default icon size never overrides it.
 */
export function Icon({ size = 16, className, ...props }: IconProps) {
	return (
		<HugeiconsIcon
			size={size}
			strokeWidth={1.5}
			aria-hidden="true"
			className={cn(size === 20 ? "size-5" : "size-4", className)}
			{...props}
		/>
	);
}
