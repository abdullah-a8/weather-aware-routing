import { Alert02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { PlanErrorDescription } from "./plan-errors";

export function PlanErrorAlert({ title, message }: PlanErrorDescription) {
	return (
		<Alert variant="destructive" className="border-destructive/40">
			<Icon icon={Alert02Icon} />
			<AlertTitle>{title}</AlertTitle>
			<AlertDescription>{message}</AlertDescription>
		</Alert>
	);
}
