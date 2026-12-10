/**
 * Read access asked for a place Zerops does not show the viewer (`useReadAccessRequests`):
 * *Ask for read access*, then that they asked.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ReadAccessRequest } from "@t3tools/client-runtime/zerops/hq";
import type { accessAsksOf } from "@t3tools/client-runtime/data";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";

import { hqNavigationAtom } from "~/state/zerops";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { Button } from "../../ui/button";
import { Text } from "~/components/ui/text";

/**
 * The group's stages and productions Zerops does not list to the viewer, by id and tier alone as
 * HQ names them (`hiddenEnvironments`); `undefined` where the viewer reaches every place.
 */
export function useHiddenEnvironments(groupId: string) {
  return useAtomValue(hqNavigationAtom).structure?.apps.find(({ id }) => id === groupId)
    ?.hiddenEnvironments;
}

export function ReadAccessAsk({
  asks,
  open,
  projectId,
}: {
  readonly asks: Pick<ReturnType<typeof useReadAccessRequests>, "ask" | "busy">;
  readonly open: ReadonlyArray<ReadAccessRequest>;
  readonly projectId: string;
}) {
  if (open.some((request) => request.projectId === projectId))
    return <Text variant="description">Read access asked</Text>;
  return (
    <Button
      disabled={asks.busy.has(projectId)}
      onClick={() => asks.ask(projectId)}
      size="sm"
      variant="secondary"
    >
      Ask for read access
    </Button>
  );
}

/**
 * The asks in the main column of the drawn project page of a person who reaches none of its
 * stages and productions: `hidden` is all HQ names of it, each place with its *Ask for read access*.
 */
export function HiddenEnvironmentAsks({
  hidden,
}: {
  readonly hidden: ReturnType<typeof accessAsksOf>;
}) {
  const asks = useReadAccessRequests(hidden.length > 0);
  if (hidden.length === 0 || !asks.available || asks.read.state !== "known") return null;
  const open = asks.read.requests;
  return (
    <div className="grid gap-2" data-zerops-surface="read-access-asks">
      {hidden.map(({ id, tier }) => (
        <div className="flex min-w-0 items-center justify-between gap-3" key={id}>
          <Text variant="description">{environmentTitle(tier, "")}</Text>
          <ReadAccessAsk asks={asks} open={open} projectId={id} />
        </div>
      ))}
      {/* An ask HQ failed or refused says why, where it was asked. */}
      {Object.entries(asks.troubles).map(([projectId, said]) => (
        <Text key={projectId} render={<p />} role="alert" variant="error">
          {said}
        </Text>
      ))}
    </div>
  );
}
