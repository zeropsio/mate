import type { ReadAccessRequestRow } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";

export function ReadAccessRequestActions({
  request,
  busy,
  granting,
  grantLabel = "Grant read access",
  onGrant,
  onDecline,
}: {
  readonly request: ReadAccessRequestRow;
  readonly busy: boolean;
  readonly granting: boolean;
  readonly grantLabel?: string;
  readonly onGrant: (request: ReadAccessRequestRow) => void;
  readonly onDecline: (request: ReadAccessRequestRow) => void;
}) {
  return (
    <>
      {request.may.grant ? (
        <Button disabled={busy || granting} onClick={() => onGrant(request)} size="sm">
          {grantLabel}
        </Button>
      ) : null}
      {request.may.decline ? (
        <Button disabled={busy} onClick={() => onDecline(request)} size="sm" variant="secondary">
          Decline
        </Button>
      ) : null}
    </>
  );
}
