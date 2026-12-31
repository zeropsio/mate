/**
 * A project another organization has now, as its old organization sees its parts, and Set up Mate
 * in the new one.
 */
import { mateMovedAwayWords } from "@t3tools/client-runtime/zerops/movedAway";
import type { ReactNode } from "react";

import { PageRows } from "~/components/settingsNext/pageRows";
import { Button } from "~/components/ui/button";
import { Page, PageBody } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { MovedPlaceRow } from "~/components/zerops/project/ProjectPlaceRow";
import { ZeropsDeleteDialog } from "~/components/zerops/ZeropsDeleteDialog";
import { deleteMovedMateWords } from "~/components/zerops/ZeropsDeleteMateDialog.logic";
import { MateEmptyStateView } from "~/components/zerops/ZeropsMateEmptyState";
import { ZeropsSetUpMateDialog } from "~/components/zerops/ZeropsSetUpMateDialog";

import { defineFlow } from "./mount";
import states from "./moved-away.states";

const noop = () => undefined;

function PlacesView({ removes }: { readonly removes: boolean }) {
  const remove = removes ? <a href="#settings" /> : undefined;
  return (
    <Page>
      <PageBody>
        <Section title="Production and stage">
          <PageRows>
            <MovedPlaceRow kind="production" onOpen={noop} remove={remove} title="Production" />
            {removes ? (
              <MovedPlaceRow kind="stage" onOpen={noop} remove={remove} title="Stage" />
            ) : null}
          </PageRows>
        </Section>
      </PageBody>
    </Page>
  );
}

function AddressView({ deletes }: { readonly deletes: boolean }) {
  const { headline, sentence } = mateMovedAwayWords({
    mate: "Wren",
    since: "2026-12-30T10:00:00.000Z",
    deletes,
  });
  return (
    <MateEmptyStateView
      coming={{
        kind: "unreachable",
        face: "sleep",
        severity: "info",
        headline,
        sentence,
        below: deletes ? (
          <Button onClick={noop} size="md" variant="secondary">
            Delete Mate
          </Button>
        ) : null,
      }}
      mate={{ name: "Wren", tint: "sky", shape: "squircle", project: "tea-shop", connected: false }}
      phase={null}
      signIn={null}
      signInStanding={null}
      unknown={null}
    />
  );
}

function DeleteView({ last }: { readonly last: boolean }) {
  return (
    <ZeropsDeleteDialog
      asksName={false}
      error={null}
      name="Wren"
      onCancel={noop}
      onConfirm={noop}
      onOpenChange={noop}
      open
      pending={false}
      subject="Mate"
      words={deleteMovedMateWords("Wren", last)}
    />
  );
}

function MovedAway({ children }: { readonly children: ReactNode }) {
  return children;
}

export default defineFlow(states, {
  frame: "page",
  view: MovedAway,
  states: {
    "places-remover": { children: <PlacesView removes /> },
    "places-reader": { children: <PlacesView removes={false} /> },
    "address-remover": { children: <AddressView deletes /> },
    "address-reader": { children: <AddressView deletes={false} /> },
    delete: { children: <DeleteView last={false} /> },
    "delete-last": { children: <DeleteView last /> },
    setup: {
      children: (
        <ZeropsSetUpMateDialog
          effect="restarts-container"
          name="Wren"
          onCancel={noop}
          onConfirm={noop}
        />
      ),
    },
  },
});
