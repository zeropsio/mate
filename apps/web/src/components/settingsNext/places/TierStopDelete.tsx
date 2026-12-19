/**
 * *Delete* on a service HQ stopped because the place's setup no longer has it (`withTierStops`), as
 * that service's own press in the place's list of services. Deleting is irreversible and a
 * person's act alone, so the press asks first; what Zerops refused stands under the service's row.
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
}: {
  readonly projectId: string;
  readonly serviceId: string;
  readonly name: string;
}) {
  const deleteService = useDeleteService();
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [trouble, setTrouble] = useState<string>();
  const confirm = () => {
    setAsking(false);
    setDeleting(true);
    setTrouble(undefined);
    deleteService(projectId, serviceId).then(
      () => setDeleting(false),
      (cause: unknown) => {
        setDeleting(false);
        setTrouble(failureWords(cause, "Zerops did not delete it."));
      },
    );
  };
  return (
    <ServiceRowPress trouble={trouble}>
      <Button disabled={deleting} onClick={() => setAsking(true)} size="sm" variant="secondary">
        {deleting ? "Deleting…" : "Delete"}
      </Button>
      <ConfirmDialog
        confirm={`Delete ${name}`}
        description={`Zerops deletes ${name} and everything it holds. You can’t undo this. The setup no longer lists it; only a change that adds it back creates it again, empty.`}
        onConfirm={confirm}
        onOpenChange={setAsking}
        open={asking}
        title={`Delete ${name}?`}
        tone="destructive"
      />
    </ServiceRowPress>
  );
}
