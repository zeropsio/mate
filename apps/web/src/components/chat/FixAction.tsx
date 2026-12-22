import { runFixMate, useFixMates } from "../../zerops/fixMates";
import { useAskMateToFix, type FixProblem } from "../../zerops/fixRequest";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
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
}: {
  readonly problem: FixProblem;
  readonly mate: FixOrigin;
  /** In a line of words (a grey line of what went wrong): a link in it, not a press beside it. */
  readonly inline?: boolean;
  readonly label?: string | undefined;
}) {
  const session = useZeropsSessionOptional();
  if (session === null || mate === undefined) return null;
  return <FixActionOffer inline={inline} label={label} mate={mate} problem={problem} />;
}

function FixActionOffer({
  problem,
  mate,
  inline,
  label,
}: {
  readonly problem: FixProblem;
  readonly mate: NonNullable<FixOrigin>;
  readonly inline: boolean;
  readonly label: string | undefined;
}) {
  const fixer = runFixMate(useFixMates(mate), mate.projectId);
  const askToFix = useAskMateToFix();
  if (fixer === undefined) return null;
  const words = label ?? `Ask ${fixer.name} to fix it`;
  if (inline) {
    return (
      <InlineButton tone="act" onClick={() => askToFix(fixer.mateProjectId, problem)}>
        {words}
      </InlineButton>
    );
  }
  return (
    <Button size="sm" variant="ghost" onClick={() => askToFix(fixer.mateProjectId, problem)}>
      {words}
    </Button>
  );
}
