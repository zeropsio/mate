/**
 * A project Zerops moved to another organization, as its old and its new organization see it, each
 * beside today's state. Drawn ahead of its code: HQ sends no such mark yet, so the words live here
 * and move into the components that will draw them.
 */
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Page, PageBody } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import type { PlaceLine as PlaceLineData } from "~/components/zerops/projects/projectCard.logic";
import {
  MateCards,
  OverviewAddMateCard,
  OverviewMateCard,
} from "~/components/zerops/system/MateCard";
import { PlaceLine } from "~/components/zerops/system/PlaceLine";
import { ZeropsDeleteDialog } from "~/components/zerops/ZeropsDeleteDialog";
import { MateEmptyStateView, type MateEmptyComing } from "~/components/zerops/ZeropsMateEmptyState";
import { ZeropsSetUpMateDialog } from "~/components/zerops/ZeropsSetUpMateDialog";

import { defineFlow } from "./mount";
import states from "./moved-away.states";

const noop = () => undefined;
const GROUP = "tea-shop";
const MOVED = "Moved away";

const STAGE: PlaceLineData = {
  projectId: "tea-shop-stage",
  kind: "stage",
  name: "stage",
  dot: "running",
  words: ["Running"],
  trouble: false,
  addresses: [],
};
const PRODUCTION: PlaceLineData = {
  ...STAGE,
  projectId: "tea-shop-production",
  kind: "production",
  name: "production",
  dot: "none",
  words: [],
};

function Place({ children }: { readonly children: ReactNode }) {
  return (
    <div data-zerops-place="" className="group/place [[data-zerops-place]+&]:border-t">
      <div className="grid gap-2 px-5 py-4 max-sm:px-4">{children}</div>
    </div>
  );
}

/** One place the reader does not reach: its ask, or that it moved and there is nothing to ask. */
function Ask({
  place = "Production",
  says,
}: {
  readonly place?: string;
  readonly says?: string | undefined;
}) {
  return (
    <div className="flex min-h-7 min-w-0 items-center justify-between gap-3">
      <Text variant="description">{says ?? place}</Text>
      {says === undefined ? (
        <Button onClick={noop} size="sm" variant="secondary">
          Ask for read access
        </Button>
      ) : null}
    </div>
  );
}

function MateOf({
  name,
  tint,
  shape,
  moved = false,
  line,
}: {
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly moved?: boolean;
  readonly line: string;
}) {
  return (
    <OverviewMateCard
      actions={
        moved ? (
          <Button onClick={noop} size="sm" variant="secondary">
            Delete Mate
          </Button>
        ) : undefined
      }
      face={<MateFace shape={shape} size={40} state={moved ? "sleep" : "idle"} tint={tint} />}
      mark={moved ? <Badge tone="neutral">{MOVED}</Badge> : undefined}
      name={name}
      onOpen={noop}
      reading={{ text: line, tone: "muted" }}
      time={moved ? null : "12m"}
    />
  );
}

function ProjectView({
  moved,
  reader,
}: {
  readonly moved: boolean;
  readonly reader: "owner" | "member";
}) {
  const owner = reader === "owner";
  return (
    <Page>
      <PageBody>
        {owner ? null : (
          <div className="grid gap-2">
            <Ask says={moved ? "Production moved to another organization." : undefined} />
            <Ask place="Stage" />
          </div>
        )}
        {owner ? (
          <Section title="Production and stage">
            <Card>
              {moved ? (
                <Place>
                  <PlaceLine
                    density="row"
                    groupId={GROUP}
                    line={PRODUCTION}
                    says={
                      <>
                        <Badge tone="neutral">{MOVED}</Badge>
                        <Text className="min-w-0" truncate variant="note">
                          In another organization now. Nothing deploys to it from here.
                        </Text>
                      </>
                    }
                    tiles={
                      <Button onClick={noop} size="sm" variant="secondary">
                        Remove Production…
                      </Button>
                    }
                  />
                </Place>
              ) : null}
              <Place>
                <PlaceLine density="row" groupId={GROUP} line={STAGE} />
              </Place>
            </Card>
          </Section>
        ) : null}
        <Section title="Mates">
          <MateCards>
            <MateOf line="Opening hours are on the page." name="Hazel" shape="gem" tint="amber" />
            {owner && moved ? (
              <MateOf
                line="In another organization now. Its code stays here."
                moved
                name="Wren"
                shape="squircle"
                tint="sky"
              />
            ) : null}
            <OverviewAddMateCard
              line="Its own workspace and preview"
              onAdd={noop}
              onAddAutomated={noop}
              why={null}
            />
          </MateCards>
        </Section>
      </PageBody>
    </Page>
  );
}

const ADDRESS: Readonly<
  Record<"today" | "today-mate-owner" | "owner" | "mate-owner", MateEmptyComing>
> = {
  today: {
    kind: "unreachable",
    face: "sleep",
    severity: "danger",
    headline: "Wren can't connect: Zerops refused its key.",
    sentence:
      "It connects again on its own if Zerops accepts its key. Hand it over to give it a new key; whoever you pick becomes its owner.",
    below: (
      <Button onClick={noop} size="md" variant="primary">
        Hand over this Mate
      </Button>
    ),
  },
  "today-mate-owner": {
    kind: "unreachable",
    face: "sleep",
    severity: "danger",
    headline: "Wren can't connect: Zerops refused its key.",
    sentence:
      "It connects again on its own if Zerops accepts its key, or once an owner or admin of the organization hands it over.",
    below: null,
  },
  owner: movedAddress(
    "",
    <Button onClick={noop} size="md" variant="secondary">
      Delete Mate
    </Button>,
  ),
  "mate-owner": movedAddress(" An owner or admin of the organization can delete it here.", null),
};

function movedAddress(ending: string, below: ReactNode): MateEmptyComing {
  return {
    kind: "unreachable",
    face: "sleep",
    severity: "info",
    headline: "Wren moved to another organization.",
    sentence: `Its conversations and files went with its project. Its code, changes and tasks stay here. Mate noticed this on 30 December.${ending}`,
    below,
  };
}

function AddressView({ as }: { readonly as: keyof typeof ADDRESS }) {
  return (
    <MateEmptyStateView
      coming={ADDRESS[as]}
      mate={{ name: "Wren", tint: "sky", shape: "squircle", project: GROUP, connected: false }}
      phase={null}
      signIn={null}
      signInStanding={null}
      unknown={null}
    />
  );
}

function DeleteView({ moved }: { readonly moved: boolean }) {
  return (
    <ZeropsDeleteDialog
      asksName={!moved}
      error={null}
      name="Wren"
      onCancel={noop}
      onConfirm={noop}
      onOpenChange={noop}
      open
      pending={false}
      subject="Mate"
      words={{
        title: "Delete Wren?",
        body: moved
          ? "This removes Wren from this organization. Nothing is deleted in the organization that has the project now. Its open Drafts here will close."
          : "The workspace Wren goes from Zerops with its 3 services and everything in them, and Wren's conversations go with it. Anything Wren hasn't pushed is lost. This can't be undone.",
        submit: "Delete Wren",
        pending: "Deleting…",
      }}
    />
  );
}

/** Today's own sentence of this dialog, which stays as it is. */
const RESTARTS_CONTAINER =
  "This turns on the Mate in the zcp service Wren already has: it writes a new key and Mate settings there and restarts that service. The project's other services do not restart.";

function SetUpView({ moved }: { readonly moved: boolean }) {
  if (!moved)
    return (
      <ZeropsSetUpMateDialog
        effect="restarts-container"
        name="Wren"
        onCancel={noop}
        onConfirm={noop}
      />
    );
  return (
    <Dialog onOpenChange={noop} open>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>Set up Mate in Wren</DialogTitle>
          <DialogDescription>{RESTARTS_CONTAINER}</DialogDescription>
          <DialogDescription>
            If someone used Mate here before, their conversations and files are still in this
            project. If that was in another organization, its AI accounts are signed out.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={noop} variant="ghost">
            Cancel
          </Button>
          <Button onClick={noop}>Set up Mate</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function MovedAway({ children }: { readonly children: ReactNode }) {
  return children;
}

export default defineFlow(states, {
  frame: "page",
  view: MovedAway,
  states: {
    "project-owner-today": { children: <ProjectView moved={false} reader="owner" /> },
    "project-owner": { children: <ProjectView moved reader="owner" /> },
    "project-member-today": { children: <ProjectView moved={false} reader="member" /> },
    "project-member": { children: <ProjectView moved reader="member" /> },
    "address-today": { children: <AddressView as="today" /> },
    "address-mate-owner-today": { children: <AddressView as="today-mate-owner" /> },
    "address-owner": { children: <AddressView as="owner" /> },
    "address-mate-owner": { children: <AddressView as="mate-owner" /> },
    "delete-today": { children: <DeleteView moved={false} /> },
    delete: { children: <DeleteView moved /> },
    "setup-today": { children: <SetUpView moved={false} /> },
    setup: { children: <SetUpView moved /> },
  },
});
