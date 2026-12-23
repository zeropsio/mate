import { MoreHorizontalIcon, PanelRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Row } from "~/components/ui/row";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardFrame,
  CardFrameDescription,
  CardFrameFooter,
  CardFrameHeader,
  CardFrameTitle,
  CardHeader,
  CardPanel,
  CardTitle,
  CARD_PAINTS,
} from "~/components/ui/card";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

function SampleCard({ variant }: { readonly variant?: "default" | "flat" | "flush" | "sheet" }) {
  return (
    <Card variant={variant}>
      <CardHeader>
        <CardTitle>storefront</CardTitle>
        <CardDescription>Node.js 22 · two containers</CardDescription>
        <CardAction>
          <Button aria-label="More" size="icon-sm" variant="ghost">
            <MoreHorizontalIcon />
          </Button>
        </CardAction>
      </CardHeader>
      <CardPanel>
        <p className="m-0 text-body">Deployed eight minutes ago from the merged code.</p>
      </CardPanel>
      <CardFooter>
        <Button size="sm" variant="secondary">
          Open logs
        </Button>
      </CardFooter>
    </Card>
  );
}

function CardSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="One thing's name, facts and actions on a bounded surface."
        title="Variants"
      >
        <SpecimenGrid size="lg">
          <Specimen label='variant="default"'>
            <div className="w-full max-w-80">
              <SampleCard />
            </div>
          </Specimen>
          <Specimen label='variant="flat"'>
            <div className="w-full max-w-80">
              <SampleCard variant="flat" />
            </div>
          </Specimen>
          <Specimen label='variant="sheet"' note="A card standing alone among its kind">
            <div className="w-full max-w-80">
              <SampleCard variant="sheet" />
            </div>
          </Specimen>
          <Specimen
            label='variant="flush"'
            note="An illustration that reaches both edges in a narrow container"
          >
            <div className="w-full max-w-80 @container">
              <SampleCard variant="flush" />
            </div>
          </Specimen>
          <Specimen
            label='variant="slot" size="md"'
            note="Only where something can be added here; an empty list is a default card"
          >
            <div className="w-full max-w-80">
              <Card size="md" variant="slot">
                <EmptyState size="line">Add a Stage: another copy of Production.</EmptyState>
              </Card>
            </div>
          </Specimen>
          <Specimen label='size="rows"' note="Rows that light their own ground">
            <div className="w-full max-w-80">
              <Card size="rows">
                <Row pressable render={<button type="button" />} size="sm" title="Shared values" />
                <Row pressable render={<button type="button" />} size="sm" title="storefront" />
              </Card>
            </div>
          </Specimen>
          <Specimen label="<CardHeader> · <CardTitle>" note="A title and nothing else">
            <div className="w-full max-w-80">
              <Card>
                <CardHeader>
                  <CardTitle>A card with a title and nothing else</CardTitle>
                </CardHeader>
              </Card>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="The state of what it holds, on its hairline; a wash card wears it as its ground too."
        title="Tones"
      >
        <SpecimenGrid size="md">
          {(["default", "ok", "busy", "attention", "failed"] as const).map((tone) => (
            <Specimen key={tone} label={`variant="flat" tone="${tone}" size="sm"`}>
              <div className="w-full max-w-72">
                <Card size="sm" tone={tone} variant="flat">
                  <span className="font-medium text-body">Release 14</span>
                  <span className="text-caption text-muted-foreground">Production · 2 min ago</span>
                </Card>
              </div>
            </Specimen>
          ))}
        </SpecimenGrid>
        <SpecimenGrid size="md">
          {(["default", "ok", "busy", "attention", "failed", "mate"] as const).map((tone) => (
            <Specimen
              key={`wash-${tone}`}
              label={`variant="wash" tone="${tone}" size="sm"`}
              {...(tone === "default"
                ? { note: "The one next step" }
                : tone === "ok"
                  ? { note: "The Mate's own home" }
                  : tone === "mate"
                    ? { note: "Mate's own: its Chief" }
                    : {})}
            >
              <div className="w-full max-w-72">
                <Card size="sm" tone={tone} variant="wash">
                  <span className="font-medium text-body">Release 14 is ready</span>
                  <span className="text-caption text-muted-foreground">3 changes since Monday</span>
                </Card>
              </div>
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="A note on a design's canvas, in the paint its writer picked: a colour that sorts notes, never a state."
        title="Sticky"
      >
        <SpecimenGrid size="md">
          {CARD_PAINTS.map((paint) => (
            <Specimen key={paint} label={`variant="sticky" paint="${paint}" size="sm"`}>
              <div className="w-full max-w-60">
                <Card paint={paint} size="sm" variant="sticky">
                  <span className="font-medium text-body">Make the hero calmer</span>
                  <span className="text-caption text-muted-foreground">Ada · on Home</span>
                </Card>
              </div>
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="A panel standing over a working canvas, on the popup's ground and lift: a design's inspector, its layers."
        title="Float"
      >
        <SpecimenGrid size="md">
          <Specimen label='variant="float"'>
            <div className="w-full max-w-60 rounded-card bg-muted p-6">
              <Card variant="float">
                <span className="px-3 py-2 font-semibold text-caption">Position</span>
                <span className="px-3 pb-3 text-caption text-muted-foreground">X 24 · Y 96</span>
              </Card>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="The whole card one press: at rest, and lit by hover or focus."
        title="Pressable"
      >
        <SpecimenGrid size="lg">
          <Specimen label="pressable · data-highlighted" note="A choice of two">
            <div className="grid w-full max-w-96 grid-cols-2 gap-2">
              <Card pressable>
                <span className="flex flex-col items-start gap-1 p-3">
                  <span className="flex items-center gap-2 font-medium text-body">
                    <PanelRightIcon className="size-4" />
                    Files
                  </span>
                  <span className="text-caption text-muted-foreground">
                    Browse the Mate's code.
                  </span>
                </span>
              </Card>
              <Card data-highlighted="" pressable>
                <span className="flex flex-col items-start gap-1 p-3">
                  <span className="flex items-center gap-2 font-medium text-body">
                    <PanelRightIcon className="size-4" />
                    Terminal
                  </span>
                  <span className="text-caption text-muted-foreground">
                    A shell in the container.
                  </span>
                </span>
              </Card>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="A card inside a card, and a frame around several." title="Nesting">
        <SpecimenGrid size="xl">
          <Specimen
            label='variant="flat" size="md" · variant="inset" size="sm"'
            note="A deeper tint inside, no second border"
          >
            <div className="w-full max-w-[28rem]">
              <Card size="md" variant="flat">
                <p className="m-0 text-body">A card on the page.</p>
                <Card size="sm" variant="inset">
                  <p className="m-0 text-muted-foreground text-body">
                    A card inside it: a deeper tint, no second border.
                  </p>
                </Card>
              </Card>
            </div>
          </Specimen>
          <Specimen
            label='variant="well" size="md" · variant="well" size="rows"'
            note="The well a working area stands in, at the card's corner"
          >
            <div className="flex w-full max-w-[28rem] flex-col gap-3 rounded-sheet bg-run-tray p-3.75">
              <Card size="md" variant="well">
                <p className="m-0 text-body">What the Mate does this moment.</p>
              </Card>
              <Card size="rows" variant="well">
                <Row pressable render={<button type="button" />} size="sm" title="storefront" />
                <Row pressable render={<button type="button" />} size="sm" title="api" />
              </Card>
            </div>
          </Specimen>
          <Specimen
            label='variant="bed" inside variant="wash" tone="attention"'
            note="The well a picture stands in on a wash card: the page's ground showing through"
          >
            <div className="w-full max-w-[28rem]">
              <Card size="md" tone="attention" variant="wash">
                <p className="m-0 font-semibold text-body">Feature crew</p>
                <Card size="md" variant="bed">
                  <p className="m-0 text-body">Leads · Builds · Reviews</p>
                </Card>
              </Card>
            </div>
          </Specimen>
          <Specimen
            label="<CardFrame> · <CardFrameHeader> · <CardFrameFooter>"
            note="A frame around two cards"
          >
            <div className="w-full max-w-96">
              <CardFrame>
                <CardFrameHeader>
                  <CardFrameTitle>Services</CardFrameTitle>
                  <CardFrameDescription>Everything the project runs.</CardFrameDescription>
                </CardFrameHeader>
                <SampleCard />
                <SampleCard />
                <CardFrameFooter>
                  <Button size="sm" variant="ghost">
                    Add a service
                  </Button>
                </CardFrameFooter>
              </CardFrame>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "card",
  title: "Card",
  purpose: "A bounded surface for one thing: its name, facts and actions.",
  group: "Kit",
  kind: "Containers",
  source: "apps/web/src/components/ui/card.tsx",
  render: () => <CardSpecimens />,
});
