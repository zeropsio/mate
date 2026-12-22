import {
  ArrowRightIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FileCodeIcon,
  ImageIcon,
  PlusIcon,
  SearchIcon,
  ShuffleIcon,
  XIcon,
} from "lucide-react";

import { Button, InlineButton, type ButtonSize, type ButtonVariant } from "~/components/ui/button";
import { Group } from "~/components/ui/group";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, SpecimenMatrix, Specimens } from "../Specimen";
import { specimenLabel, variantsOf } from "../specimenLabel";

const VARIANTS = variantsOf<ButtonVariant>({
  primary: true,
  secondary: true,
  outline: true,
  ghost: true,
  "ghost-muted": true,
  "ghost-aside": true,
  inverting: true,
  affirming: true,
  destructive: true,
  link: true,
  "destructive-ghost": true,
  sidebar: true,
  send: true,
  scrim: true,
  warning: true,
  address: true,
  title: true,
  bare: true,
  "adobe-express": true,
});

/** Drawn on a ground of their own (`scrim` on the picture stage) or by their content (`bare`, `title`). */
const MATRIX_VARIANTS = VARIANTS.filter(
  (variant) => variant !== "scrim" && variant !== "bare" && variant !== "title",
);

const SIZES = variantsOf<ButtonSize>({
  "2xs": true,
  xs: true,
  sm: true,
  md: true,
  lg: true,
  "icon-2xs": true,
  "icon-xs": true,
  "icon-sm": true,
  "icon-md": true,
  "icon-md-key": true,
});

const TEXT_SIZES = SIZES.filter((size) => !size.startsWith("icon"));
const ICON_SIZES = SIZES.filter((size) => size.startsWith("icon"));

const INLINE_TONES = ["default", "muted", "plain", "destructive", "picker", "token"] as const;

function ButtonSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="One primary press for the next step; the rest stand beside it, quieter."
        title="In use"
      >
        <SpecimenGrid size="md">
          <Specimen label='variant="secondary" · (defaults)' note="A dialog's footer">
            <div className="flex items-center gap-2">
              <Button variant="secondary">Cancel</Button>
              <Button>Create project</Button>
            </div>
          </Specimen>
          <Specimen
            label='size="icon-sm" variant="ghost" · size="sm" variant="secondary"'
            note="A dense row's tools"
          >
            <div className="flex items-center gap-1">
              <Button aria-label="Add" size="icon-sm" variant="ghost">
                <PlusIcon />
              </Button>
              <Button size="sm" variant="secondary">
                Open
              </Button>
            </div>
          </Specimen>
          <Specimen label='size="lg"' note="A page's one hero action">
            <Button size="lg">Set up HQ</Button>
          </Specimen>
          <Specimen
            label='shape="round" size="icon-md" · shape="round" size="sm" variant="secondary"'
            note="The composer's send, a pill under a name"
          >
            <div className="flex items-center gap-2">
              <Button aria-label="Send" shape="round" size="icon-md">
                <ArrowUpIcon />
              </Button>
              <Button shape="round" size="sm" variant="secondary">
                <ShuffleIcon />
                Shuffle
              </Button>
            </div>
          </Specimen>
          <Specimen
            label='size="icon-md" variant="sidebar"'
            note="The menu's top row, on the menu's ground"
          >
            <div className="flex items-center gap-1 rounded-card bg-sidebar p-2">
              <Button aria-label="Search" size="icon-md" variant="sidebar">
                <SearchIcon />
              </Button>
              <Button aria-label="New Mate" size="icon-md" variant="sidebar">
                <PlusIcon />
              </Button>
            </div>
          </Specimen>
          <Specimen
            label='variant="secondary" · variant="destructive"'
            note="What deletes, beside its way out"
          >
            <div className="flex items-center gap-2">
              <Button variant="secondary">Keep it</Button>
              <Button variant="destructive">Delete Fen</Button>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="Presses drawn for one place: the composer, a picture's stage, a waiting count, a tile."
        title="Special grounds"
      >
        <SpecimenGrid size="md">
          <Specimen
            label='variant="send" · shape="round"'
            note="The composer's send, held, and its pills"
          >
            <div className="flex items-center gap-2">
              <Button aria-label="Send" shape="round" size="icon-md" variant="send">
                <ArrowUpIcon />
              </Button>
              <Button aria-label="Send" disabled shape="round" size="icon-md" variant="send">
                <ArrowUpIcon />
              </Button>
              <Button shape="round" variant="send">
                Refine
              </Button>
              <Group>
                <Button shape="round" variant="send">
                  Implement
                </Button>
                <Button
                  aria-label="Implementation actions"
                  shape="round"
                  size="icon-md"
                  variant="send"
                >
                  <ChevronDownIcon />
                </Button>
              </Group>
            </div>
          </Specimen>
          <Specimen label='variant="scrim" size="icon-md"' note="On a picture's dark stage">
            <div className="flex items-center gap-2 rounded-card bg-stage p-3">
              <Button aria-label="The picture before" size="icon-md" variant="scrim">
                <ChevronLeftIcon />
              </Button>
              <Button aria-label="The picture after" size="icon-md" variant="scrim">
                <ChevronRightIcon />
              </Button>
              <Button aria-label="Close picture" data-pressed="" size="icon-md" variant="scrim">
                <XIcon />
              </Button>
            </div>
          </Specimen>
          <Specimen
            label='variant="warning" shape="round" size="2xs" · size="sm"'
            note="A count that opens what waits: 2xs on a tile, sm in a row"
          >
            <div className="flex items-center gap-3">
              <Button aria-label="3 waiting on you" shape="round" size="2xs" variant="warning">
                3
              </Button>
              <Button aria-label="12 waiting on you" shape="round" size="2xs" variant="warning">
                12
              </Button>
              <Button aria-label="2 waiting on you" shape="round" size="sm" variant="warning">
                2
              </Button>
              <Button
                aria-label="2 waiting on you"
                data-pressed=""
                shape="round"
                size="sm"
                variant="warning"
              >
                2
              </Button>
            </div>
          </Specimen>
          <Specimen label='variant="title"' note="A card's name that opens the card">
            <Button variant="title">
              <Text variant="headline">Add dark mode</Text>
            </Button>
          </Specimen>
          <Specimen label='variant="bare"' note="A press whose picture or tile is its look">
            <div className="flex items-center gap-3">
              <Button aria-label="Open the screenshot" className="cursor-zoom-in" variant="bare">
                <span className="flex h-20 w-32 items-center justify-center overflow-hidden rounded-control border border-border/60 bg-card text-muted-foreground">
                  <ImageIcon className="size-6" />
                </span>
              </Button>
              <Button className="block aspect-square w-28" variant="bare">
                <span className="flex size-full flex-col items-center justify-center gap-2 rounded-control border border-border bg-muted p-3 text-center text-caption font-medium transition-colors hover:bg-accent/60">
                  <ImageIcon className="size-6" />A design
                </span>
              </Button>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock title="Variants and text sizes">
        <SpecimenMatrix
          rowProp="variant"
          rows={MATRIX_VARIANTS}
          columnProp="size"
          columns={TEXT_SIZES}
          render={(variant, size) => (
            <Button size={size} variant={variant}>
              Deploy
            </Button>
          )}
        />
      </SpecimenBlock>
      <SpecimenBlock title="Variants and icon sizes">
        <SpecimenMatrix
          rowProp="variant"
          rows={MATRIX_VARIANTS}
          columnProp="size"
          columns={ICON_SIZES}
          render={(variant, size) => (
            <Button aria-label="Add" size={size} variant={variant}>
              <PlusIcon />
            </Button>
          )}
        />
      </SpecimenBlock>
      <SpecimenBlock note="data-pressed is the hover look, held still." title="States">
        <SpecimenMatrix
          rowProp="variant"
          rows={MATRIX_VARIANTS}
          columnProp="state"
          columnLabel={(state) => (state === "rest" ? "(at rest)" : state)}
          columns={["rest", "data-pressed", "disabled", "aria-disabled", "loading"] as const}
          render={(variant, state) => {
            if (state === "loading") {
              return (
                <Button disabled variant={variant}>
                  <Spinner />
                  Deploying
                </Button>
              );
            }
            return (
              <Button
                aria-disabled={state === "aria-disabled" || undefined}
                data-pressed={state === "data-pressed" ? "" : undefined}
                disabled={state === "disabled"}
                variant={variant}
              >
                Deploy
              </Button>
            );
          }}
        />
      </SpecimenBlock>
      <SpecimenBlock title="Icons, long words and links">
        <SpecimenGrid>
          <Specimen label="<PlusIcon /> first" note="A leading icon">
            <Button>
              <PlusIcon />
              New project
            </Button>
          </Specimen>
          <Specimen label='variant="secondary" · <ArrowRightIcon /> last' note="A trailing icon">
            <Button variant="secondary">
              Continue
              <ArrowRightIcon />
            </Button>
          </Specimen>
          <Specimen label='variant="secondary" in a 160 px box' note="Long words">
            <div className="flex w-40">
              <Button variant="secondary">Deploy the storefront to every preview</Button>
            </div>
          </Specimen>
          <Specimen
            label='variant="link" render={<a href="#button" />}'
            note="A link drawn as a press"
          >
            <Button render={<a href="#button" />} variant="link">
              A link that looks like a button
            </Button>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="A press that sits inside a sentence." title="InlineButton">
        <SpecimenGrid size="md">
          {INLINE_TONES.map((tone) => (
            <Specimen key={tone} label={`<InlineButton ${specimenLabel({ tone })}>`}>
              <span className="text-body">
                Changes wait for review. <InlineButton tone={tone}>Open them</InlineButton>
              </span>
            </Specimen>
          ))}
          <Specimen label="text-body · <ArrowUpRightIcon /> last" note="An icon is the words' size">
            <span className="text-body">
              Released to{" "}
              <InlineButton render={<a href="#button" />}>
                storefront.zerops.app
                <ArrowUpRightIcon aria-hidden="true" />
              </InlineButton>
            </span>
          </Specimen>
          <Specimen label='text-caption · tone="muted" · <FileCodeIcon /> first'>
            <span className="text-caption">
              <InlineButton tone="muted">
                <FileCodeIcon aria-hidden="true" />
                zerops.yml
              </InlineButton>
            </span>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "button",
  title: "Button",
  purpose:
    "The one action: primary for the single next step, secondary beside it, ghost for quiet tools, destructive only for what deletes, link inside text; send in the composer's ink, scrim on a picture's stage, warning for a count that opens what waits, address on what opens something running, title for a card's name, bare around a picture or tile. A rectangle on the control radius; md by default, sm in dense rows, lg for a page's one hero action.",
  group: "Chosen",
  kind: "Actions",
  source: "apps/web/src/components/ui/button.tsx",
  render: () => <ButtonSpecimens />,
});
