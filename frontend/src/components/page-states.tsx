import { Alert02Icon, MapPinOffIcon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { PanelMessage } from "@/components/panel-message";
import { Button, buttonVariants } from "@/components/ui/button";
import { useDocumentTitle } from "@/hooks/use-document-title";

/** A whole page with one message: the app's panel, centred, and no map. */
function MessagePage({ children }: { children: ReactNode }) {
	return (
		<main className="flex min-h-dvh items-center justify-center bg-muted p-3">
			<div className="w-full max-w-(--panel-width) rounded-2xl bg-background pt-3 shadow-(--shadow-float) md:pt-0">
				{children}
			</div>
		</main>
	);
}

/**
 * In place of a page that crashed. The error itself is in the console, not
 * here. Both ways out load the app afresh, leaving behind whatever broke.
 */
export function PageCrashed() {
	useDocumentTitle("Something went wrong");
	return (
		<MessagePage>
			<PanelMessage
				alert
				icon={Alert02Icon}
				title="Something went wrong"
				actions={
					<>
						<Button onClick={() => window.location.reload()} className="h-10">
							Reload
						</Button>
						<a
							href="/"
							className={buttonVariants({
								variant: "outline",
								className: "h-10",
							})}
						>
							Plan a trip
						</a>
					</>
				}
			>
				Reload the page, or plan a new trip.
			</PanelMessage>
		</MessagePage>
	);
}

/** For an address no page has. */
export function PageNotFound() {
	useDocumentTitle("Page not found");
	return (
		<MessagePage>
			<PanelMessage
				icon={MapPinOffIcon}
				title="Page not found"
				actions={
					<Link to="/" className={buttonVariants({ className: "h-10" })}>
						Plan a trip
					</Link>
				}
			>
				Check the address, or plan a trip.
			</PanelMessage>
		</MessagePage>
	);
}
