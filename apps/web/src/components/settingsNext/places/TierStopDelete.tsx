/**
 * *Delete* on a service HQ stopped because the place's setup no longer has it (`withTierStops`), as
 * that service's own press in the place's list of services. Deleting is irreversible and a
 * person's act alone, so the press asks first. HQ then says whether the setup still needs it: its no,
 * or no answer, stands in the same dialog and nothing is sent; what Zerops did not finish stands
 * under the service's row.
 *
 * The place's page holds the dialog, not the row: what refuses a deletion (somebody started the
 * service, a change took it back) takes the row's press away, and the person still reads why.
 */
import { failureWords } from "@t3tools/shared/failureWords";
import { useState, type ReactElement, type ReactNode } from "react";

import { ConfirmDialog } from "~/components/ConfirmDialog";
import { Button } from "~/components/ui/button";
import { useDeleteService } from "~/zerops/deleteService";

import { ServiceRowPress } from "./PlaceServiceList";
import type { BandServiceRow } from "./places.logic";

type AskedService = Pick<BandServiceRow, "serviceId" | "name">;
type Sent = "deleting" | { readonly trouble: string } | undefined;

export function TierStopDelete({
  projectId,
  children,
}: {
  readonly projectId: string | undefined;
  /** The page, given a row's press: none on a service nobody deletes. */
  readonly children: (actionOf: (row: BandServiceRow) => ReactElement | undefined) => ReactNode;
}) {
  const deleteService = useDeleteService();
  // Kept once the dialog closes, so its words stay while it leaves.
  const [asked, setAsked] = useState<AskedService>();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [refused, setRefused] = useState<string>();
  const [sent, setSent] = useState<ReadonlyMap<string, Sent>>(new Map());
  const mark = (serviceId: string, now: Sent) =>
    setSent((held) => new Map(held).set(serviceId, now));

  const ask = ({ serviceId, name }: AskedService) => {
    setAsked({ serviceId, name });
    setRefused(undefined);
    setOpen(true);
  };
  const confirm = ({ serviceId }: AskedService, project: string) => {
    setChecking(true);
    setRefused(undefined);
    mark(serviceId, undefined);
    deleteService(project, serviceId).then(
      ({ ended }) => {
        setChecking(false);
        setOpen(false);
        mark(serviceId, "deleting");
        ended().then(
          () => mark(serviceId, undefined),
          (cause: unknown) =>
            mark(serviceId, { trouble: failureWords(cause, "Zerops did not delete it.") }),
        );
      },
      (cause: unknown) => {
        setChecking(false);
        setRefused(failureWords(cause, "It was not deleted. Try again."));
      },
    );
  };

  const actionOf = (row: BandServiceRow) => {
    const now = sent.get(row.serviceId);
    const busy = now === "deleting" || row.tierStop?.deleting === true;
    const trouble = typeof now === "object" ? now.trouble : undefined;
    const offered = busy || row.tierStop?.deletable === true;
    if (projectId === undefined || (!offered && trouble === undefined)) return undefined;
    return (
      <ServiceRowPress trouble={trouble}>
        {offered ? (
          <Button disabled={busy} onClick={() => ask(row)} size="sm" variant="secondary">
            {busy ? "Deleting…" : "Delete"}
          </Button>
        ) : null}
      </ServiceRowPress>
    );
  };
  return (
    <>
      {children(actionOf)}
      {asked === undefined || projectId === undefined ? null : (
        <ConfirmDialog
          answer={{ pending: checking, waiting: "Checking…", refused }}
          confirm={`Delete ${asked.name}`}
          description={`Zerops deletes ${asked.name} and everything it holds. You can’t undo this. If a change adds it back to the setup, it is created again, empty.`}
          onConfirm={() => confirm(asked, projectId)}
          onOpenChange={setOpen}
          open={open}
          title={`Delete ${asked.name}?`}
          tone="destructive"
        />
      )}
    </>
  );
}
