import { FlaskConicalIcon, RocketIcon } from "lucide-react";

import { Card } from "~/components/ui/card";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { SectionHelp } from "~/components/ui/section-help";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

export default defineKitSection({
  id: "section-help",
  title: "SectionHelp",
  purpose:
    "What a section's words mean, for somebody who meets them here first: a quiet ? after its title that opens one sentence a word and the page that says the rest.",
  group: "Chosen",
  kind: "Containers",
  source: "apps/web/src/components/ui/section-help.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock
        note="Point at the section: the ? comes after its title, and nothing moves. Under a finger it always stands."
        title="On its section"
      >
        <SpecimenGrid size="xl">
          <Specimen label="<Section help>" note="Each word wears its own row's mark">
            <div className="w-full max-w-[36rem]">
              <Section
                help={
                  <SectionHelp
                    about="Production and stage"
                    more={{ label: "How they fit together", href: "https://docs.zerops.io" }}
                    words={[
                      {
                        name: "Production",
                        line: "The app your users reach, updated by each release.",
                        mark: (
                          <LogoTile>
                            <RocketIcon />
                          </LogoTile>
                        ),
                      },
                      {
                        name: "Stage",
                        line: "An optional copy at its own address, for testing together or a demo.",
                        mark: (
                          <LogoTile>
                            <FlaskConicalIcon />
                          </LogoTile>
                        ),
                      },
                    ]}
                  />
                }
                title="Production and stage"
              >
                <Card variant="flat">
                  <Row
                    lead={
                      <LogoTile>
                        <RocketIcon />
                      </LogoTile>
                    }
                    line="v0.1.17, live since today 12:02"
                    title="Production"
                  />
                </Card>
              </Section>
            </div>
          </Specimen>
          <Specimen label="<Section count help>" note="After the count, words with no mark">
            <div className="w-full max-w-[36rem]">
              <Section
                count={3}
                help={
                  <SectionHelp
                    about="Who has access"
                    more={{ label: "What each person can see", href: "https://docs.zerops.io" }}
                    words={[
                      { name: "Full access", line: "Changes anything here." },
                      { name: "Read access", line: "Sees it, changes nothing." },
                    ]}
                  />
                }
                title="Who has access"
              >
                <Card variant="flat">
                  <Row line="Owner" title="Petra Malá" />
                </Card>
              </Section>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
