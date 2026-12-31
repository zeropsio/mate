import type { BrowserPress } from "@t3tools/client-runtime/data";
import type { ReactNode } from "react";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { SpinnerOver } from "~/components/ui/spinner";

export function BrowserActions({
  name,
  press,
  beside,
  confirm,
  end,
}: {
  readonly name: string;
  readonly press: BrowserPress | undefined;
  /** Another press on the same row, before these. */
  readonly beside?: ReactNode;
  /** Present where its code can be compared; otherwise it can only be signed out. */
  readonly confirm?: (() => void) | undefined;
  readonly end: () => void;
}) {
  const waiting = press?.state === "confirming" || press?.state === "ending";
  const failure =
    press?.state === "unknown"
      ? "We don't know yet, try again"
      : press?.state === "refused"
        ? press.failure
        : null;
  const ending = press?.state === "ending";
  return (
    <span className="ml-auto grid min-w-0 justify-items-end gap-1">
      <span className="flex flex-wrap justify-end gap-2">
        {beside}
        {confirm ? (
          <>
            <Button size="sm" variant="primary" disabled={waiting} onClick={confirm}>
              <SpinnerOver waitsFor={press?.state === "confirming" ? "Confirming" : undefined}>
                Same code, it's me
              </SpinnerOver>
            </Button>
            <Button size="sm" variant="secondary" disabled={waiting} onClick={end}>
              <SpinnerOver waitsFor={ending ? "Signing out" : undefined}>Not me</SpinnerOver>
            </Button>
          </>
        ) : (
          <Button
            aria-label={`Sign out ${name}`}
            size="sm"
            variant="secondary"
            disabled={waiting}
            onClick={end}
          >
            <SpinnerOver waitsFor={ending ? "Signing out" : undefined}>Sign out</SpinnerOver>
          </Button>
        )}
      </span>
      {failure ? <Failure size="line" cause={failure} /> : null}
    </span>
  );
}
