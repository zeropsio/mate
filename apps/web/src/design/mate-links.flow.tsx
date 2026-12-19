import type { ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";
import { MateMainPreview } from "~/components/zerops/place/MateMainPreview";
import { PlaceDoors } from "~/components/zerops/place/PlaceDoors";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { OverviewMateCard } from "~/components/zerops/system/MateCard";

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
 * A Mate's main preview where it appears, from one answer (`mateMainPreviewOf`): its card's door
 * on the project page and the pop it opens, and the section of its own page.
 */
function MateLinks() {
  return (
    <div className="grid items-start gap-10 p-4 md:grid-cols-2 md:p-8">
      <Surface title="Project page · its card and its door's pop">
        <ul className="grid w-96 max-w-full">
          <OverviewMateCard
            doors={<PlaceDoors look="card" name={name} sites={{ groupId, mateProjectId }} />}
            face={<MateFace size={32} state="idle" tint="violet" />}
            name={name}
            onOpen={undefined}
            reading={{ text: "Ready for the next task", tone: "muted", lift: undefined }}
            time={null}
          />
        </ul>
        {/* What the door's pop shows, open. */}
        <Card size="sm">
          <MateMainPreview form="pop" groupId={groupId} mateProjectId={mateProjectId} />
        </Card>
      </Surface>
      <Surface title="Its page">
        <MateMainPreview form="page" groupId={groupId} mateProjectId={mateProjectId} />
      </Surface>
    </div>
  );
}

export default defineFlow(states, { view: MateLinks, frame: "page", states: mateLinksFixtures });
