import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { cn } from "cn";

function Menu({ ...props }: MenuPrimitive.Root.Props) {
	return <MenuPrimitive.Root data-slot="menu" {...props} />;
}

function MenuTrigger({ ...props }: MenuPrimitive.Trigger.Props) {
	return <MenuPrimitive.Trigger data-slot="menu-trigger" {...props} />;
}

/** A list of actions on the shared float surface, like a popover. */
function MenuContent({
	className,
	side = "bottom",
	sideOffset = 6,
	align = "end",
	alignOffset = 0,
	...props
}: MenuPrimitive.Popup.Props &
	Pick<
		MenuPrimitive.Positioner.Props,
		"align" | "alignOffset" | "side" | "sideOffset"
	>) {
	return (
		<MenuPrimitive.Portal>
			<MenuPrimitive.Positioner
				side={side}
				sideOffset={sideOffset}
				align={align}
				alignOffset={alignOffset}
				collisionPadding={8}
				className="isolate z-50 outline-none"
			>
				<MenuPrimitive.Popup
					data-slot="menu-content"
					className={cn(
						"flex max-h-(--available-height) min-w-40 origin-(--transform-origin) flex-col overflow-y-auto rounded-2xl bg-popover p-1.5 text-sm text-popover-foreground shadow-(--shadow-float) outline-none transition-[scale,opacity] duration-150 ease-out data-ending-style:scale-98 data-ending-style:opacity-0 data-starting-style:scale-98 data-starting-style:opacity-0",
						className,
					)}
					{...props}
				/>
			</MenuPrimitive.Positioner>
		</MenuPrimitive.Portal>
	);
}

/** A 36 px row: a 16 px icon, then the action in sentence case. */
function MenuItem({ className, ...props }: MenuPrimitive.Item.Props) {
	return (
		<MenuPrimitive.Item
			data-slot="menu-item"
			className={cn(
				"flex h-9 cursor-default items-center gap-2.5 rounded-lg px-2.5 outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
				className,
			)}
			{...props}
		/>
	);
}

function MenuSeparator({ className, ...props }: MenuPrimitive.Separator.Props) {
	return (
		<MenuPrimitive.Separator
			data-slot="menu-separator"
			className={cn("-mx-1.5 my-1.5 h-px bg-border", className)}
			{...props}
		/>
	);
}

export { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger };
