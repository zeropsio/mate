/**
 * A stop's services HQ stopped because the tier no longer declares them (`stopTierStops`): why each
 * stands, and *Delete* where the tier itself dropped it. Deleting is irreversible and a person's
 * act alone, so it asks first.
 */
import { ConfirmDialog } from "~/components/ConfirmDialog";
import type { StopTierStop } from "@t3tools/client-runtime/zerops/flow";
import { useState } from "react";

import { useDeleteService } from "../../zerops/deleteService";
import { Button } from "../ui/button";
import { Text } from "~/components/ui/text";
import { List } from "~/components/ui/list";
import { failureWords } from "@t3tools/shared/failureWords";

export function StopTierStops({
  projectId,
  rows,
  rowClassName,
}: {
  readonly projectId: string;
  readonly rows: ReadonlyArray<StopTierStop>;
  readonly rowClassName: string;
}) {
  const deleteService = useDeleteService();
  const [asking, setAsking] = useState<StopTierStop | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<{ readonly hostname: string; readonly text: string }>();
  if (rows.length === 0) return null;
  const confirm = (row: StopTierStop) => {
    setAsking(null);
    if (row.deletable === undefined) return;
    setDeleting(row.hostname);
    setTrouble(undefined);
    deleteService(projectId, row.deletable.serviceId).then(
      () => setDeleting(null),
      (cause: unknown) => {
        setDeleting(null);
        setTrouble({
          hostname: row.hostname,
          text: failureWords(cause, "Zerops did not delete it."),
        });
      },
    );
  };
  return (
    <>
      <List className="flex flex-col" data-zerops-surface="stop-tier-stops" render={<ul />}>
        {rows.map((row) => (
          <li className={rowClassName} data-zerops-tier-stop={row.hostname} key={row.hostname}>
            <span className="flex min-w-0 flex-col">
              <Text className="min-w-0" truncate variant="description">
                {row.hostname} · {row.line}
              </Text>
              {trouble?.hostname === row.hostname ? (
                <Text variant="error">{trouble.text}</Text>
              ) : null}
            </span>
            {row.deletable === undefined ? (
              <span />
            ) : (
              <Button
                disabled={deleting !== null}
                onClick={() => setAsking(row)}
                size="sm"
                variant="secondary"
              >
                {deleting === row.hostname ? "Deleting…" : "Delete"}
              </Button>
            )}
          </li>
        ))}
      </List>
      <ConfirmDialog
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        open={asking !== null}
        title={`Delete ${asking?.hostname}?`}
        description={`Zerops deletes ${asking?.hostname} and everything it holds. You can’t undo this. Its tier no longer declares it; only a change that declares it again brings a new one back.`}
        confirm={`Delete ${asking?.hostname}`}
        tone="destructive"
        onConfirm={() => {
          if (asking !== null) confirm(asking);
        }}
      />
    </>
  );
}
