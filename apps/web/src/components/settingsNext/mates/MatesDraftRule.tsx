import { changePressWords, type ApplicationLadder } from "@t3tools/client-runtime/zerops";
import { ChevronDownIcon } from "lucide-react";

import { Card } from "~/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { ProjectDraftModes } from "~/components/zerops/projectMerging/ProjectDraftModes";
import type { AppMergers } from "~/zerops/useAppMergers";

/**
 * The rule every Mate's drafts follow, under the Mates list (`draftRule`): one row naming how drafts
 * start, which unfolds its choices in place, saved on choice, where changing them is offered.
 */
export function MatesDraftRule({
  app,
  ladder,
  nameOf,
}: {
  readonly app: Pick<AppMergers, "modes" | "people">;
  readonly ladder: ApplicationLadder | undefined;
  readonly nameOf: (id: string) => string | undefined;
}) {
  const settings = app.modes.rule;
  const canChange = settings.kind === "known" && settings.changeable;
  const line =
    settings.kind === "reading" ? (
      <Loading label="Reading draft settings" shape="line" />
    ) : settings.kind === "unavailable" ? (
      <Failure cause="Draft settings are unavailable." size="line" />
    ) : (
      changePressWords(settings.mode, ladder).label
    );
  const title = "How drafts start";
  return (
    <Section title="For every Mate">
      <Card size="rows">
        {canChange ? (
          <Collapsible>
            <Row
              size="sm"
              title={title}
              line={line}
              pressable
              meta={<ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground" />}
              render={<CollapsibleTrigger />}
            />
            <CollapsiblePanel>
              <div className="px-2.5 pb-3">
                <ProjectDraftModes
                  controls={app.modes.controls}
                  ladder={ladder}
                  mergers={app.people ?? null}
                  modes={settings.rows}
                  nameOf={nameOf}
                />
              </div>
            </CollapsiblePanel>
          </Collapsible>
        ) : (
          <Row size="sm" title={title} line={line} />
        )}
      </Card>
    </Section>
  );
}
