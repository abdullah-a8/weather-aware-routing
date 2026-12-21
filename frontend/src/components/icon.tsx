import {
	HugeiconsIcon,
	type HugeiconsIconProps,
	type IconSvgElement,
} from "@hugeicons/react";
import { cn } from "cn";

const STROKE_WIDTH = 1.5;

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
			strokeWidth={STROKE_WIDTH}
			aria-hidden="true"
			className={cn(size === 20 ? "size-5" : "size-4", className)}
			{...props}
		/>
	);
}

/**
 * The same glyph as SVG markup, for elements built outside React (a MapLibre
 * marker): one icon family across the app, at 16 px with the same stroke.
 */
export function iconMarkup(icon: IconSvgElement): string {
	const shapes = icon
		.map(([tag, { key: _key, ...attrs }]) => {
			const attributes = Object.entries({
				...attrs,
				strokeWidth: STROKE_WIDTH,
			})
				.map(([name, value]) => `${kebab(name)}="${value}"`)
				.join(" ");
			return `<${tag} ${attributes}/>`;
		})
		.join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke-width="${STROKE_WIDTH}" aria-hidden="true">${shapes}</svg>`;
}

function kebab(name: string): string {
	return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}
