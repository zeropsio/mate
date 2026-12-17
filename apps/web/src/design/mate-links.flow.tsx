import type { ReactNode } from "react";

import { AppBarView } from "~/components/chat/appBar/AppBar";
import { Card } from "~/components/ui/card";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import {
  MateNextReleaseBarLine,
  MateNextReleaseBody,
  MateNextReleaseList,
  NextReleaseLabel,
  NextReleaseStandingWords,
  showsNextRelease,
  useNextReleaseLinks,
} from "~/components/zerops/place/NextReleaseLinks";
import { PlaceDoors } from "~/components/zerops/place/PlaceDoors";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { OverviewMateCard } from "~/components/zerops/system/MateCard";

import { CREW_AND_DRAFT_BAR, harnessAppBar } from "./app-bar.fixtures";
import { MATE_LINKS, mateLinksFixtures, type MateLinksProps } from "./mate-links.fixtures";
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
 * A Mate's one link, the next release, where each surface shows it, from one answer
 * (`nextReleaseLinksOf`): its card's Sites and the Next release row on the project page, its page's
 * Addresses, its card in the app bar.
 */
function MateLinks({ atWork }: MateLinksProps) {
  const links = useNextReleaseLinks(groupId, mateProjectId);
  return (
    <div className="grid grid-cols-3 items-start gap-10 p-8">
      <Surface title="Project page · its card's Sites">
        <ul className="grid w-96">
          <OverviewMateCard
            doors={<PlaceDoors look="card" name={name} sites={{ groupId, mateProjectId }} />}
            face={<MateFace size={32} state="idle" tint="violet" />}
            name={name}
            onOpen={undefined}
            reading={{ text: "Ready for the next task", tone: "muted", lift: undefined }}
            time={null}
          />
        </ul>
        {/* Its Sites as they open: what the popover over the card shows. */}
        <Card size="sm">
          <MateNextReleaseBody groupId={groupId} links={links} />
        </Card>
        {/* The project page's Next release row: what it holds, counted. */}
        <span className="flex min-w-0 items-center gap-2" data-mate-links-row="">
          <NextReleaseLabel groupId={groupId} inLine />
          <NextReleaseStandingWords counted inLine standing={links.standing} />
        </span>
      </Surface>
      <Surface title="Its page">
        <Section title="Addresses">
          <Card size="sm">
            <MateNextReleaseList groupId={groupId} mateProjectId={mateProjectId} />
          </Card>
        </Section>
      </Surface>
      <Surface title="App bar · its card">
        <AppBarView
          {...harnessAppBar({
            mate: { name, tint: "violet", state: "idle" },
            ...(atWork === true ? { bar: CREW_AND_DRAFT_BAR } : {}),
          })}
          mateLine={
            showsNextRelease(links) ? (
              <MateNextReleaseBarLine groupId={groupId} links={links} />
            ) : undefined
          }
          onSettings={nothing}
          open="mate"
        />
      </Surface>
    </div>
  );
}

export default defineFlow(states, { view: MateLinks, frame: "page", states: mateLinksFixtures });
