import { problemSaid } from "@t3tools/client-runtime/zerops/hq";
import { TriangleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { FailureDetails } from "~/components/ui/failure";

type Problem = Parameters<typeof problemSaid>[0];

/** Where a finding's fix is the Mate's (`problemSaid`'s `asksMate`) and no ask is offered. */
const MATE_FIXES = "A Mate of this project fixes this in the code or setup files.";

/**
 * What HQ found, in every sheet: each finding one statement in the product's words, then what the
 * reader does next. Where the fix is a change the Mate makes, the surface's own step holds the one
 * press, *Ask ‹Mate› to fix it* (`asked`), and the finding names nothing more to do; where it is a
 * read HQ could not make just now and the step holds *Check again* (`again`), the same. HQ's own
 * sentence, instruction and identifiers are a person's to quote, not to read first: they open
 * under *Details*.
 */
export function HqProblems({
  problems,
  asked = false,
  again = false,
}: {
  readonly problems: ReadonlyArray<Problem> | undefined;
  /** The surface's step holds *Ask ‹Mate› to fix it*; absent where the reader has no Mate to ask. */
  readonly asked?: boolean;
  /** The surface's step holds *Check again*, which asks HQ's review again. */
  readonly again?: boolean;
}) {
  if (problems === undefined || problems.length === 0) return null;
  return (
    <section aria-label="What HQ found">
      <ol className="m-0 grid list-none gap-2 p-0">
        {problems.map((problem, index) => {
          const said = problemSaid(problem);
          const next =
            again && said.temporary
              ? undefined
              : (said.next ?? (said.asksMate && !asked ? MATE_FIXES : undefined));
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
