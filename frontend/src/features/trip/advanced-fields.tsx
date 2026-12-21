import { Collapsible } from "@base-ui/react/collapsible";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { type Control, Controller, useWatch } from "react-hook-form";
import { Icon } from "@/components/icon";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { formatPounds } from "@/lib/format";
import type { TripFormValues, ValidTrip } from "./trip-schema";
import { WeightInput } from "./weight-input";

type AdvancedFieldsProps = {
	control: Control<TripFormValues, unknown, ValidTrip>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
};

/** Tare Weight and Hours of Service: sensible defaults, rarely changed. */
export function AdvancedFields({
	control,
	open,
	onOpenChange,
}: AdvancedFieldsProps) {
	const [tare, hos] = useWatch({
		control,
		name: ["tare_weight_lb", "hours_of_service"],
	});
	const summary = `Tare ${tare === null ? "not set" : `${formatPounds(tare)} lb`}, Hours of Service ${hos ? "on" : "off"}`;

	return (
		<Collapsible.Root
			open={open}
			onOpenChange={onOpenChange}
			className="rounded-lg border"
		>
			<Collapsible.Trigger className="group flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50">
				<span className="font-medium">Advanced</span>
				<span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
					{summary}
				</span>
				<Icon
					icon={ArrowDown01Icon}
					className="shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-180"
				/>
			</Collapsible.Trigger>
			<Collapsible.Panel className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0">
				<div className="flex flex-col gap-5 border-t px-3 pt-3 pb-4">
					<Controller
						control={control}
						name="tare_weight_lb"
						render={({ field, fieldState }) => (
							<Field data-invalid={fieldState.invalid || undefined}>
								<FieldLabel htmlFor="tare_weight_lb">Tare Weight</FieldLabel>
								<WeightInput
									id="tare_weight_lb"
									ref={field.ref}
									value={field.value}
									onChange={field.onChange}
									onBlur={field.onBlur}
									aria-invalid={fieldState.invalid || undefined}
									aria-describedby="tare_weight_lb-help tare_weight_lb-error"
								/>
								<FieldDescription id="tare_weight_lb-help">
									The empty truck and trailer.
								</FieldDescription>
								<FieldError
									id="tare_weight_lb-error"
									errors={[fieldState.error]}
								/>
							</Field>
						)}
					/>
					<Controller
						control={control}
						name="hours_of_service"
						render={({ field }) => (
							<Field orientation="horizontal" className="items-start">
								<FieldContent>
									<FieldLabel htmlFor="hours_of_service">
										Hours of Service
									</FieldLabel>
									<FieldDescription>
										Adds the 30-minute breaks and 10-hour rests federal driving
										limits require to every ETA.
									</FieldDescription>
								</FieldContent>
								<Switch
									id="hours_of_service"
									nativeButton
									render={<button type="button" />}
									checked={field.value}
									onCheckedChange={field.onChange}
									className="mt-0.5"
								/>
							</Field>
						)}
					/>
				</div>
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}
