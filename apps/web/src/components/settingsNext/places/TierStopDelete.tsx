/**
 * *Delete* on a service HQ stopped because the place's setup no longer has it (`withTierStops`), as
 * that service's own press in the place's list of services. Deleting is irreversible and a
 * person's act alone, so the press asks first. HQ then says whether the setup still needs it: its no,
 * or no answer, stands in the same dialog and nothing is sent; what Zerops did not finish stands
 * under the service's row.
 */
import { failureWords } from "@t3tools/shared/failureWords";
import { useState } from "react";

import { ConfirmDialog } from "~/components/ConfirmDialog";
import { Button } from "~/components/ui/button";
import { useDeleteService } from "~/zerops/deleteService";

import { ServiceRowPress } from "./PlaceServiceList";

export function TierStopDelete({
  projectId,
  serviceId,
  name,
  going = false,
}: {
  readonly projectId: string;
  readonly serviceId: string;
  readonly name: string;
  /** Zerops deletes it already, whoever asked. */
  readonly going?: boolean;
}) {
  const deleteService = useDeleteService();
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [trouble, setTrouble] = useState<string>();
  const [checking, setChecking] = useState(false);
  const [refused, setRefused] = useState<string>();
  const ask = (open: boolean) => {
    setAsking(open);
    setRefused(undefined);
  };
  const confirm = () => {
    setChecking(true);
    setRefused(undefined);
    setTrouble(undefined);
    deleteService(projectId, serviceId).then(
      ({ ended }) => {
        setChecking(false);
        setAsking(false);
        setDeleting(true);
        ended().then(
          () => setDeleting(false),
          (cause: unknown) => {
            setDeleting(false);
            setTrouble(failureWords(cause, "Zerops did not delete it."));
          },
        );
      },
      (cause: unknown) => {
        setChecking(false);
        setRefused(failureWords(cause, "It was not deleted. Try again."));
      },
    );
  };
  const busy = deleting || going;
  return (
    <ServiceRowPress trouble={trouble}>
      <Button disabled={busy} onClick={() => ask(true)} size="sm" variant="secondary">
        {busy ? "Deleting…" : "Delete"}
      </Button>
      <ConfirmDialog
        answer={{ pending: checking, waiting: "Checking…", refused }}
        confirm={`Delete ${name}`}
        description={`Zerops deletes ${name} and everything it holds. You can’t undo this. If a change adds it back to the setup, it is created again, empty.`}
        onConfirm={confirm}
        onOpenChange={ask}
        open={asking}
        title={`Delete ${name}?`}
        tone="destructive"
      />
    </ServiceRowPress>
  );
}
