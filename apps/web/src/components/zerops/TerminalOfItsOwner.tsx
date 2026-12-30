import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import { ArrowUpRightIcon, TerminalSquareIcon } from "lucide-react";

import { RightPanelPage } from "~/components/RightPanelPage";
import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";

/**
 * The Terminal page for someone who does not operate the Mate: whose terminal it is, and their own
 * way into the server.
 */
export function TerminalOfItsOwner({
  owner,
  serviceId,
}: {
  /** Whose Mate it is, by name; absent while nobody has said it. */
  readonly owner: string | undefined;
  /** The Mate's service on Zerops; absent while it is not known. */
  readonly serviceId: string | undefined;
}) {
  return (
    <RightPanelPage kind="terminal">
      <EmptyState
        action={
          serviceId === undefined ? undefined : (
            <Button
              render={<a href={serviceDashboardUrl(serviceId)} rel="noreferrer" target="_blank" />}
              size="sm"
              variant="secondary"
            >
              Open in Platform
              <ArrowUpRightIcon aria-hidden="true" />
            </Button>
          )
        }
        mark={<TerminalSquareIcon aria-hidden="true" className="size-6 text-muted-foreground" />}
        title={owner === undefined ? "This terminal is its owner's" : `This terminal is ${owner}'s`}
      >
        You can get into the server through Zerops.
      </EmptyState>
    </RightPanelPage>
  );
}
