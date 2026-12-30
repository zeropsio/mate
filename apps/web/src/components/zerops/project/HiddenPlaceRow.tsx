/**
 * A Production or Stage Zerops hides from the reader, as one of the project page's rows: that they
 * have no access, whom their ask waits for or who said not now, and the press to ask.
 */
import type { PlaceRowRead } from "@t3tools/client-runtime/data/projections/place";

import { PageRow } from "~/components/settingsNext/pageRows";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import type { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

export function HiddenPlaceRow({
  row,
  requests,
}: {
  readonly row: PlaceRowRead;
  readonly requests: Pick<
    ReturnType<typeof useReadAccessRequests>,
    "available" | "ask" | "busy" | "troubles" | "retry"
  >;
}) {
  const { action } = row;
  const projectId = action?.kind === "askRead" ? action.environmentId : undefined;
  // An ask HQ failed or refused says why, where it was asked.
  const trouble = projectId === undefined ? row.cause : requests.troubles[projectId];
  return (
    <PageRow
      badges={<span className="text-muted-foreground">{row.state?.word}</span>}
      fix={
        action === undefined ? undefined : (
          <Button
            disabled={
              !action.offered ||
              (projectId !== undefined && (!requests.available || requests.busy.has(projectId)))
            }
            onClick={projectId === undefined ? requests.retry : () => requests.ask(projectId)}
            size="sm"
            variant="secondary"
          >
            {action.label}
          </Button>
        )
      }
      line={trouble === undefined ? row.why : <Failure cause={trouble} role="alert" size="line" />}
      title={row.name}
    />
  );
}
