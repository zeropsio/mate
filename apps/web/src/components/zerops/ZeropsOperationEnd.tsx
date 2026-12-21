/** The End of an operation HQ offers it on, asked once more before it is sent. */
import { ConfirmDialog } from "~/components/ConfirmDialog";
import { useState } from "react";

import { Button } from "../ui/button";
import { operationEndWords } from "./ZeropsOperationEnd.logic";

/** The confirmation of an End, for a surface that opens it from its own press (a menu's row). */
export function ZeropsOperationEndDialog({
  kind,
  name,
  open,
  onOpenChange,
  onEnd,
}: {
  /** The operation's kind, which decides what the confirmation says stays. */
  readonly kind: string;
  /** What the person knows it by. */
  readonly name: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onEnd: () => void;
}) {
  const words = operationEndWords(kind, name);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={words.title}
      description={words.description}
      confirm="End it"
      tone="destructive"
      onConfirm={onEnd}
    />
  );
}

export function ZeropsOperationEnd({
  kind,
  name,
  disabled = false,
  busy = false,
  onEnd,
}: {
  /** The operation's kind, which decides what the confirmation says stays. */
  readonly kind: string;
  /** What the person knows it by. */
  readonly name: string;
  readonly disabled?: boolean | undefined;
  /** Its End is on its way to HQ: it says *Ending…* and holds (`useOperationPresses`). */
  readonly busy?: boolean | undefined;
  readonly onEnd: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        aria-busy={busy || undefined}
        disabled={disabled || busy}
        onClick={() => setAsking(true)}
        size="sm"
        type="button"
        variant="destructive-ghost"
      >
        {busy ? "Ending…" : "End"}
      </Button>
      <ZeropsOperationEndDialog
        kind={kind}
        name={name}
        onEnd={onEnd}
        onOpenChange={setAsking}
        open={asking}
      />
    </>
  );
}
