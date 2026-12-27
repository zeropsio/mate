/**
 * Handing a Mate to a person: a Mate made *for* a colleague, a leaver's, one being reassigned, or
 * one whose key Zerops refused needs somebody to say whose it is now. Whoever HQ says may hand it
 * over picks; HQ records its new owner and gives it a new key, as an operation its row follows.
 *
 * One list, one verb. The list is the organization's active members as Zerops answers the person's
 * own read (`mateHandOver.logic.ts`), and nobody is picked until the person picks. The dialog stays
 * while HQ answers the start, and says its refusal; Hand it over asks again.
 */
import { Failure } from "~/components/ui/failure";
import { useId, useState } from "react";

import { HAND_OVER_WORDS } from "@t3tools/client-runtime/zerops/hq";
import type { HandOverCandidate } from "../../zerops/mateHandOver.logic";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Text } from "../ui/text";

/** A person in the list and in the closed field: the name, and under it what tells them apart or why they cannot be picked. */
function CandidateLines({ person }: { readonly person: HandOverCandidate }) {
  const line = person.refused ?? person.detail;
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate">{person.name}</span>
      {line === null ? null : (
        <Text truncate variant="meta">
          {line}
        </Text>
      )}
    </span>
  );
}

export function ZeropsAssignMateForm({
  projectName,
  candidates,
  chiefStays = false,
  onCancel,
  onSubmit,
  pending,
  error,
  readingOrganization,
  readFailed,
}: {
  readonly projectName: string;
  /** Whom the Mate may be handed over to. */
  readonly candidates: ReadonlyArray<HandOverCandidate>;
  /** It is a live Chief with a working key: it goes to nobody, and the dialog says so. */
  readonly chiefStays?: boolean | undefined;
  /** The organization whose people are still being read, while there is nobody to pick yet. */
  readonly readingOrganization?: string | undefined;
  /** The organization whose people could not be read, and the way to read them again. */
  readonly readFailed?:
    | { readonly organization: string; readonly onReadAgain: () => void }
    | undefined;
  readonly onCancel: () => void;
  /** The person picked, by their person id (HQ's `ownerUserId`). */
  readonly onSubmit: (ownerUserId: string) => void;
  /** HQ is answering the hand-over. */
  readonly pending: boolean;
  /** Why HQ refused it or where it stopped, in its words; null before either. */
  readonly error: string | null;
}) {
  const id = useId();
  const [selected, setSelected] = useState("");
  const candidate = candidates.find((person) => person.userId === selected);
  const canSubmit =
    !pending &&
    readingOrganization === undefined &&
    readFailed === undefined &&
    candidate !== undefined &&
    candidate.refused === undefined;

  if (chiefStays)
    return (
      <div className="flex min-h-0 flex-col" data-zerops-surface="assign-mate">
        <DialogHeader>
          <DialogTitle>Hand {projectName} over</DialogTitle>
          <DialogDescription>{HAND_OVER_WORDS.chief_stays}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onCancel} type="button" variant="ghost">
            Close
          </Button>
        </DialogFooter>
      </div>
    );

  return (
    <form
      className="flex min-h-0 flex-col"
      data-zerops-surface="assign-mate"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSubmit) return;
        onSubmit(selected);
      }}
    >
      <DialogHeader>
        <DialogTitle>Hand {projectName} over</DialogTitle>
        <DialogDescription>
          Whoever you pick becomes this Mate's single owner, and it gets a new key. Previous owner
          grants are removed; everyone else's access follows their organization and project
          permissions. Personal agent logins stay with their signer: the new owner must use their
          own account to run an agent.
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-member`}>Owner</Label>
          <Select
            disabled={pending || readingOrganization !== undefined || readFailed !== undefined}
            onValueChange={(userId) => {
              if (userId !== null) setSelected(userId);
            }}
            value={candidate === undefined ? null : selected}
          >
            <SelectTrigger
              aria-busy={readingOrganization === undefined ? undefined : true}
              autoFocus
              className="min-h-10 sm:min-h-10"
              id={`${id}-member`}
            >
              <SelectValue
                placeholder={
                  readingOrganization === undefined
                    ? "Pick a person"
                    : `Reading ${readingOrganization}…`
                }
              >
                {candidate === undefined ? null : <CandidateLines person={candidate} />}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup alignItemWithTrigger={false} className="max-w-(--available-width)">
              {candidates.map((person) => (
                <SelectItem
                  disabled={person.refused !== undefined}
                  key={person.userId}
                  value={person.userId}
                >
                  <CandidateLines person={person} />
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        {readFailed === undefined ? null : (
          <div className="mt-3 flex flex-col items-start gap-3">
            <p className="text-body text-foreground" role="alert">
              Couldn't read {readFailed.organization}'s members from Zerops.
            </p>
            <Button onClick={readFailed.onReadAgain} size="sm" type="button" variant="secondary">
              Try again
            </Button>
          </div>
        )}
      </DialogPanel>
      <DialogFooter>
        <Failure cause={error} className="me-auto min-h-5 self-center" role="alert" size="line" />
        <Button onClick={onCancel} type="button" variant="ghost">
          Cancel
        </Button>
        <Button aria-busy={pending || undefined} disabled={!canSubmit} type="submit">
          Hand it over
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ZeropsAssignMateDialog({
  onOpenChange,
  ...form
}: Parameters<typeof ZeropsAssignMateForm>[0] & {
  readonly onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogPopup>
        <ZeropsAssignMateForm {...form} />
      </DialogPopup>
    </Dialog>
  );
}
