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
}: {
  readonly problem: FixProblem;
  readonly mate: FixOrigin;
  /** In a line of words (a grey line of what went wrong): a link in it, not a press beside it. */
  readonly inline?: boolean;
}) {
  const session = useZeropsSessionOptional();
  if (session === null || mate === undefined) return null;
  return <FixActionOffer inline={inline} mate={mate} problem={problem} />;
}

function FixActionOffer({
  problem,
  mate,
  inline,
}: {
  readonly problem: FixProblem;
  readonly mate: NonNullable<FixOrigin>;
  readonly inline: boolean;
}) {
  const fixer = runFixMate(useFixMates(mate), mate.projectId);
  const askToFix = useAskMateToFix();
  if (fixer === undefined) return null;
  if (inline) {
    return (
      <InlineButton onClick={() => askToFix(fixer.mateProjectId, problem)}>
        Ask {fixer.name} to fix it
      </InlineButton>
    );
  }
  return (
    <Button size="sm" variant="link" onClick={() => askToFix(fixer.mateProjectId, problem)}>
      Ask {fixer.name} to fix it
    </Button>
  );
}
