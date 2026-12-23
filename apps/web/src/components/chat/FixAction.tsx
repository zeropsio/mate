import { runFixMate, useFixMates, useFixMatesSettled } from "../../zerops/fixMates";
import { useAskMateToFix, type FixProblem } from "../../zerops/fixRequest";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import type { ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";

type FixOrigin = { readonly projectId: string; readonly groupId: string | undefined } | undefined;

/**
 * "Ask Nova to fix it" (S6): the run's own Mate, with the problem written into
 * its composer — not sent. Only while it is the person's: a colleague's Mate is
 * theirs to ask (D6), and another of the person's would be pointed at a service
 * that is not its own (`runFixMate`). Outside a Zerops session there is no Mate
 * to ask.
 */
export function FixAction({
  problem,
  mate,
  inline = false,
  label,
  otherwise = null,
  variant = "link",
}: {
  readonly problem: FixProblem;
  readonly mate: FixOrigin;
  /** In a line of words (a grey line of what went wrong): a link in it, not a press beside it. */
  readonly inline?: boolean;
  readonly label?: string | undefined;
  /** The step where there is no Mate of the person's to ask: its room is kept until that is known. */
  readonly otherwise?: ReactNode;
  readonly variant?: "link" | "secondary";
}) {
  const session = useZeropsSessionOptional();
  if (session === null || mate === undefined) return otherwise;
  return (
    <FixActionOffer
      inline={inline}
      label={label}
      mate={mate}
      otherwise={otherwise}
      problem={problem}
      variant={variant}
    />
  );
}

function FixActionOffer({
  problem,
  mate,
  inline,
  label,
  otherwise,
  variant,
}: {
  readonly problem: FixProblem;
  readonly mate: NonNullable<FixOrigin>;
  readonly inline: boolean;
  readonly label: string | undefined;
  readonly otherwise: ReactNode;
  readonly variant: "link" | "secondary";
}) {
  const fixer = runFixMate(useFixMates(mate), mate.projectId);
  const settled = useFixMatesSettled();
  const askToFix = useAskMateToFix();
  if (fixer === undefined)
    return settled || otherwise === null ? (
      otherwise
    ) : (
      <span className="invisible">{otherwise}</span>
    );
  const words = label ?? `Ask ${fixer.name} to fix it`;
  if (inline) {
    return (
      <InlineButton onClick={() => askToFix(fixer.mateProjectId, problem)}>{words}</InlineButton>
    );
  }
  return (
    <Button size="sm" variant={variant} onClick={() => askToFix(fixer.mateProjectId, problem)}>
      {words}
    </Button>
  );
}
