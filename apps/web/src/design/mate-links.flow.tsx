import type { ReactNode } from "react";

import { AppBarView } from "~/components/chat/appBar/AppBar";
import { Card } from "~/components/ui/card";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import {
  MateMainSitesLine,
  MateMainSitesList,
  useMateMainSites,
} from "~/components/zerops/place/MateMainSites";
import { PlaceDoors } from "~/components/zerops/place/PlaceDoors";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { OverviewMateCard } from "~/components/zerops/system/MateCard";

import { harnessAppBar } from "./app-bar.fixtures";
import { MATE_LINKS, mateLinksFixtures } from "./mate-links.fixtures";
import { defineFlow } from "./mount";
import states from "./mate-links.states";

const { groupId, mateProjectId, name } = MATE_LINKS;
const nothing = () => undefined;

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
 * A Mate's own links where each surface shows them, from one answer (`mateMainSitesOf`): its card's
 * Sites on the project page, its page's Addresses, its card in the app bar.
 */
function MateLinks() {
  const sites = useMateMainSites(groupId, mateProjectId).sites;
  return (
    <div className="grid grid-cols-3 items-start gap-10 p-8">
      <Surface title="Project page · its card's Sites">
        <ul className="grid w-80">
          <OverviewMateCard
            doors={<PlaceDoors look="card" name={name} sites={{ groupId, mateProjectId }} />}
            face={<MateFace size={32} state="idle" tint="violet" />}
            name={name}
            onOpen={undefined}
            reading={{ text: "Ready for the next task", tone: "muted", lift: undefined }}
            time={null}
          />
        </ul>
      </Surface>
      <Surface title="Its page">
        <Section title="Addresses">
          <Card size="sm">
            <MateMainSitesList groupId={groupId} mateProjectId={mateProjectId} />
          </Card>
        </Section>
      </Surface>
      <Surface title="App bar · its card">
        <AppBarView
          {...harnessAppBar({ mate: { name, tint: "violet", state: "idle" } })}
          mateLine={sites === undefined ? undefined : <MateMainSitesLine sites={sites} />}
          onSettings={nothing}
          open="mate"
        />
      </Surface>
    </div>
  );
}

export default defineFlow(states, { view: MateLinks, frame: "page", states: mateLinksFixtures });
