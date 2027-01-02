/**
 * A project another organization has now, as its old organization sees its parts, and Set up Mate
 * in the new one.
 */
import type { ReactNode } from "react";

import { PageRows } from "~/components/settingsNext/pageRows";
import { PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import { Page, PageBody } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { MateMovedAwayView } from "~/components/zerops/MateMovedAwayView";
import { MovedPlaceRow } from "~/components/zerops/project/ProjectPlaceRow";
import { ZeropsDeleteDialog } from "~/components/zerops/ZeropsDeleteDialog";
import { ZeropsSetUpMateDialog } from "~/components/zerops/ZeropsSetUpMateDialog";

import { deleteWrenWords } from "./moved-away.fixtures";
import { defineFlow } from "./mount";
import states from "./moved-away.states";

const noop = () => undefined;

function PlacesView({ removes }: { readonly removes: boolean }) {
  const remove = (place: string) =>
    removes ? <PlacePageLink groupId="tea-shop" place={place} sub="settings" /> : undefined;
  return (
    <Page>
      <PageBody>
        <Section help={null} title="Production and stage">
          <PageRows>
            <MovedPlaceRow
              kind="production"
              onOpen={noop}
              remove={remove("production")}
              title="Production"
            />
            {removes ? (
              <MovedPlaceRow kind="stage" onOpen={noop} remove={remove("stage")} title="Stage" />
            ) : null}
          </PageRows>
        </Section>
      </PageBody>
    </Page>
  );
}

function AddressView({ deletes }: { readonly deletes: boolean }) {
  return (
    <MateMovedAwayView
      deletes={deletes}
      mate={{ name: "Wren", tint: "sky", shape: "squircle", project: "tea-shop", connected: false }}
      name="Wren"
      onDelete={noop}
      since="2026-12-30T10:00:00.000Z"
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
      words={deleteWrenWords(last)}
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
