import { problemSaid } from "@t3tools/client-runtime/zerops/hq";
import { PROCESS_PRESS_WORDS as PROCESS_PRESS } from "@t3tools/client-runtime/zerops/phaseWords";
import { TriangleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { FailureDetails } from "~/components/ui/failure";

import { StepPress } from "../process/ProcessLine";

type Problem = Parameters<typeof problemSaid>[0];

/** Where a finding's fix is the Mate's (`problemSaid`'s `asksMate`) and none is offered to ask. */
const MATE_FIXES = "A Mate of this project fixes this in the code or setup files.";

/**
 * What HQ found, in both reviews: each finding one statement in the product's words, then what the
 * reader does next — or, where the fix is a change the Mate makes, *Ask ‹Mate› to fix it* (`ask`),
 * the same press and send path as every other ask to fix, which sends the Mate the whole finding.
 * HQ's own sentence, instruction and identifiers are a person's to quote, not to read first: they
 * open under *Details*.
 */
export function HqProblems({
  problems,
  ask,
  askBeside = false,
}: {
  readonly problems: ReadonlyArray<Problem> | undefined;
  /** The reader's Mate to ask, and the ask; absent where they have none in the project. */
  readonly ask?: { readonly mate: string; readonly onAsk: (problem: Problem) => void } | undefined;
  /** The surface's own step holds the ask (Put it live's): the findings name nothing more to do. */
  readonly askBeside?: boolean;
}) {
  if (problems === undefined || problems.length === 0) return null;
  return (
    <section aria-label="What HQ found">
      <ol className="m-0 grid list-none gap-2 p-0">
        {problems.map((problem, index) => {
          const said = problemSaid(problem);
          const next =
            said.next ??
            (said.asksMate && ask === undefined && !askBeside ? MATE_FIXES : undefined);
          return (
            <li key={index}>
              <Alert
                controlAlignment="first-line"
                icon={<TriangleAlertIcon aria-hidden="true" />}
                role="group"
                surface="tint"
                variant="warning"
              >
                <AlertTitle>{said.what}</AlertTitle>
                <AlertDescription>
                  {next === undefined ? null : <p className="m-0">{next}</p>}
                  {said.asksMate && ask !== undefined ? (
                    <span className="mt-2 flex">
                      <StepPress
                        onPress={() => ask.onAsk(problem)}
                        press={{
                          act: "ask-to-fix",
                          ...PROCESS_PRESS.askToFix(ask.mate),
                          look: "secondary",
                        }}
                      />
                    </span>
                  ) : null}
                  <FailureDetails fields={said.details} />
                </AlertDescription>
              </Alert>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
