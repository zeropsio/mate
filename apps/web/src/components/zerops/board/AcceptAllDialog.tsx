/**
 * Accept all N…'s confirmation (`useAcceptAll`): the Drafts it accepts by number and title, each
 * as HQ offers it now and with merge where HQ's Accept merges, then HQ's refusals by number.
 */
import type { AcceptAllState } from "~/zerops/useAcceptAll";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../ui/alert-dialog";
import { Button } from "../../ui/button";
import { List } from "../../ui/list";
import { StateWord } from "../../ui/state-word";
import { Text } from "../../ui/text";

export function AcceptAllDialog({
  state,
  onConfirm,
  onClose,
}: {
  readonly state: AcceptAllState;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}) {
  const accepts = state.kind === "idle" ? [] : state.accepts;
  const count = String(accepts.length);
  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open={state.kind !== "idle"}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Accept {count} Drafts?</AlertDialogTitle>
          <AlertDialogDescription>
            Each is accepted as it stands now, as its own Accept would.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="px-6">
          <List>
            {accepts.map((accept) => (
              <li className="flex min-w-0 items-baseline gap-2" key={accept.number}>
                <Text className="shrink-0 tabular-nums" render={<span />} variant="meta">
                  {accept.number}
                </Text>
                <Text className="min-w-0 truncate" render={<span />} variant="heading">
                  {accept.title}
                </Text>
                {accept.wish === "merge" ? (
                  <Text className="shrink-0" render={<span />} variant="remark">
                    then merges
                  </Text>
                ) : null}
              </li>
            ))}
          </List>
        </div>
        {state.kind === "refused" ? (
          <div className="grid gap-1 px-6" role="alert">
            {state.refusals.map((words) => (
              <StateWord key={words} tone="danger">
                {words}
              </StateWord>
            ))}
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="secondary" />}>
            {state.kind === "refused" ? "Close" : "Cancel"}
          </AlertDialogClose>
          {state.kind === "refused" ? null : (
            <Button disabled={state.kind === "accepting"} onClick={onConfirm}>
              {state.kind === "accepting" ? "Accepting…" : `Accept all ${count}`}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
