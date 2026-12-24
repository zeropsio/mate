import type { ReactNode } from "react";

import { Failure } from "../ui/failure";
import { Text } from "../ui/text";

/**
 * A creation form's one line under its press: why it refused (`Failure` line); nothing otherwise.
 * What the press waits on is drawn in the press itself, a spinner, and only spoken here: a line
 * that comes and goes would move what stands under it. The live region stays mounted and only its
 * content changes, so a screen reader hears each change once. Fields name it with
 * `aria-describedby` by its `id`.
 */
export function PressLine({
  id,
  waiting,
  slow,
  refusal,
  className,
}: {
  readonly id: string;
  /** What the press waits on, spoken ("Checking which names are taken…"). */
  readonly waiting?: string | undefined;
  /** Why what the press waits on is late: seen, and no refusal, for the press still goes. */
  readonly slow?: string | undefined;
  /** Why the press refused; said instead of what it waits on. */
  readonly refusal?: ReactNode | undefined;
  /** Layout only: where the line stands, and whether it gives its room back while it says nothing. */
  readonly className?: string | undefined;
}) {
  return (
    <div
      aria-live="polite"
      className={
        refusal === undefined && slow === undefined && waiting !== undefined ? "sr-only" : className
      }
      id={id}
    >
      {refusal !== undefined ? (
        <Failure cause={refusal} size="line" />
      ) : slow !== undefined ? (
        <Text render={<p />} variant="remark">
          {slow}
        </Text>
      ) : (
        waiting
      )}
    </div>
  );
}
