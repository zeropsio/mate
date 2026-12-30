import type { ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";
import { PageRows } from "~/components/settingsNext/pageRows";
import { MateMainPreview } from "~/components/zerops/place/MateMainPreview";
import { ProjectMateRow } from "~/components/zerops/project/ProjectMateRow";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PageRows } from "~/components/settingsNext/pageRows";

import { MATE_LINKS, mateLinksFixtures } from "./mate-links.fixtures";
import { defineFlow } from "./mount";
import states from "./mate-links.states";

const { groupId, mateProjectId, name } = MATE_LINKS;

function Surface({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="grid content-start gap-3" data-mate-links-surface={title}>
      <Text render={<h3 />} variant="meta">
        {title}
      </Text>
      {children}
    </section>
  );
}

/**
 * A Mate's main preview where it appears, from one answer (`mateMainPreviewOf`): its app's button
 * on its row on the project page, the pop its menu opens, and the section of its own page.
 */
function MateLinks() {
  return (
    <div className="grid items-start gap-10 p-4 md:grid-cols-2 md:p-8">
      <Surface title="Project page · its row, and its menu's pop">
        <PageRows>
          <ProjectMateRow
            app={{ groupId, mateProjectId }}
            face={<MateFace size={40} state="idle" tint="violet" />}
            name={name}
            onOpen={undefined}
            reading={{ text: "Ready for the next task", tone: "muted" }}
            theirs={false}
            time={null}
          />
        </PageRows>
        {/* What the menu's pop shows, open. */}
        <Card size="sm">
          <MateMainPreview form="pop" groupId={groupId} mateProjectId={mateProjectId} />
        </Card>
      </Surface>
      <Surface title="Its page">
        <PageRows>
          <MateMainPreview form="row" groupId={groupId} mateProjectId={mateProjectId} />
        </PageRows>
      </Surface>
    </div>
  );
}

export default defineFlow(states, { view: MateLinks, frame: "page", states: mateLinksFixtures });
