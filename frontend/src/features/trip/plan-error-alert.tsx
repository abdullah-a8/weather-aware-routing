import { TriangleAlertIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { PlanErrorDescription } from "./plan-errors";

export function PlanErrorAlert({ title, message }: PlanErrorDescription) {
	return (
		<Alert variant="destructive" className="border-destructive/40">
			<TriangleAlertIcon aria-hidden="true" />
			<AlertTitle>{title}</AlertTitle>
			<AlertDescription>{message}</AlertDescription>
		</Alert>
	);
}
