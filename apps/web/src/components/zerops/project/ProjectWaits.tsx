import { flowStandingLine, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { Fragment, useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { SectionHeader } from "~/components/ui/section";

import { projectWaitWords, type ProjectWait } from "../projects/projectCard.logic";
import { ChangeList, ChangeRow, changeRowLine, lineChangeKey, SectionAction } from "../system";
import { PAGE_GROUP } from "./pageLayout";
import type { ProjectWaitGroup } from "./projectPage.logic";

/** How many rows of one Mate's changes to review stand before "+ N more from …". */
const WAITS_SHOWN = 2;

const ASK_LINE: Record<Extract<ProjectWait, { kind: "ask" }>["ask"], string> = {
  question: "Asks you",
  plan: "Has a plan for you",
  failed: "Stopped on an error",
  "sign-in": "Waiting for your sign-in",
};

/** What waits on the person here, a row per ask or change. The release is in Production. */
export function ProjectWaits({
  groups,
  onOpenChange,
}: {
  readonly groups: ReadonlyArray<ProjectWaitGroup>;
  readonly onOpenChange: (pull: FlowPullRequest, from: HTMLElement) => void;
}) {
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(() => new Set());
  if (groups.length === 0) return null;
  const count = groups.reduce((total, group) => total + group.rows.length, 0);
  return (
    <section aria-labelledby="pp-waits" className={PAGE_GROUP} data-zerops-surface="project-waits">
      <SectionHeader count={count} id="pp-waits" title="Waiting on you" />
      <Card>
        {/* A card of rows: their hover runs to its edge less a hair. */}
        <div className="grid gap-0.5 p-2">
          <ChangeList look="flush" page>
            {groups.map(({ wait, rows, face, onVerb }) => {
              const shown = unfolded.has(wait.key) ? rows : rows.slice(0, WAITS_SHOWN);
              const more = rows.length - shown.length;
              return (
                <Fragment key={wait.key}>
                  {shown.map((pull) => {
                    if (pull !== null)
                      return (
                        <ChangeRow
                          at={pull.updatedAt}
                          face={face}
                          key={lineChangeKey(pull)}
                          line={changeRowLine(
                            wait.mate.name,
                            flowStandingLine(pull)?.words ?? "Waiting on you",
                          )}
                          onOpen={(from) => onOpenChange(pull, from)}
                          open
                          pull={pull}
                        />
                      );
                    const words = projectWaitWords(wait);
                    if (wait.kind === "review")
                      return (
                        <ChangeRow
                          face={face}
                          key={wait.key}
                          line={wait.mate.name}
                          onOpen={onVerb}
                          open
                          title={words.text}
                        />
                      );
                    return (
                      <ChangeRow
                        face={face}
                        key={wait.key}
                        line={changeRowLine(wait.mate.name, ASK_LINE[wait.ask])}
                        title={words.text}
                        verb={
                          <Button
                            onClick={(event) => onVerb(event.currentTarget)}
                            size="sm"
                            variant="secondary"
                          >
                            {words.verb}
                          </Button>
                        }
                      />
                    );
                  })}
                  {more > 0 ? (
                    <li className="flex ps-9.5 pe-2">
                      <SectionAction
                        onClick={() => {
                          setUnfolded((now) => new Set([...now, wait.key]));
                        }}
                      >
                        + {more} more from {wait.mate.name}
                      </SectionAction>
                    </li>
                  ) : null}
                </Fragment>
              );
            })}
          </ChangeList>
        </div>
      </Card>
    </section>
  );
}
