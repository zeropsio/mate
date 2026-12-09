import { useAtomValue } from "@effect/atom-react";
import type { ReactNode } from "react";
import type {
  PlaceRowAction,
  PlaceRowRead,
  PlaceRowsRead,
} from "@t3tools/client-runtime/data/projections/place";

import { AddCard } from "~/components/ui/add-card";
import { useProjectSpend } from "~/components/zerops/projects/ProjectSpend";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useProjectDevWork } from "~/components/zerops/system/useProjectDevWork";
import { DevLine } from "~/components/zerops/primitives/DraftRow";
import { placeRowsAtom } from "~/zerops/applicationFlow";
import { useOpenAddStage, useOpenPutLive } from "~/zerops/placeSheet";
import { useProjectOffers } from "~/zerops/projectDoor";

import { useProjectMateCards } from "../mates/MatesSection";
import type { PlaceSubPageId, SettingsSearch } from "../settingsNext.logic";
import { PlacePage, PlaceProjectFooter } from "./PlacePage";
import { placeSubPage } from "./places.logic";
import { PlaceSubPage } from "./PlaceSubPage";
import { PlaceFooterLine, PlacesView } from "./PlacesView";

/**
 * The Places tab: every place as one card (`PlacesView`), a place's own page (`PlacePage`), or
 * one of its Addresses and Vault pages (`PlaceSubPage`). Each place's action runs where HQ offers
 * it: Put it live and Add a Stage open their sheet over Places.
 */
export function PlacesSection({
  application,
  groupId,
  place,
  sub,
  addresses,
  askRead,
  when,
}: {
  readonly application: ApplicationPlaces;
  readonly groupId: string;
  readonly place?: string | undefined;
  /** One of the place's pages below its page, drawn in the column with a trail back. */
  readonly sub?: PlaceSubPageId | undefined;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
  /** Asks for read access to a place the reader cannot reach. */
  readonly askRead: (projectId: string) => void;
  /** Moments on the reader's clock (`useAddressTime`). */
  readonly when: (at: string | undefined) => string | undefined;
}) {
  const rows = useAtomValue(placeRowsAtom(groupId));
  const unavailable = application.groupRead === "unavailable";
  if (place !== undefined && sub !== undefined)
    return (
      <PlaceSubPage
        addresses={addresses}
        groupId={groupId}
        page={placeSubPage(unavailable ? "unavailable" : rows.read, rows.rows, place)}
        place={place}
        sub={sub}
      />
    );
  if (place !== undefined)
    return (
      <PlacePage
        groupId={groupId}
        place={place}
        rows={rows}
        unavailable={unavailable}
        when={when}
      />
    );
  return (
    <PlacesCards
      askRead={askRead}
      devLine={<PlacesDevLine application={application} groupId={groupId} />}
      groupId={groupId}
      rows={rows}
      unavailable={unavailable}
      when={when}
    />
  );
}

/** Dev's line on Places: its Mates' Drafts and Previews, as the Overview says them. */
function PlacesDevLine({
  groupId,
  application,
}: {
  readonly groupId: string;
  readonly application: Parameters<typeof useProjectDevWork>[1];
}) {
  const dev = useProjectDevWork(groupId, application);
  return dev === undefined ? null : <DevLine dev={dev} />;
}

function PlacesCards({
  devLine,
  askRead,
  groupId,
  rows,
  unavailable,
  when,
}: {
  readonly devLine: ReactNode;
  readonly askRead: (projectId: string) => void;
  readonly groupId: string;
  readonly rows: PlaceRowsRead;
  readonly unavailable: boolean;
  readonly when: (at: string | undefined) => string | undefined;
}) {
  const openPutLive = useOpenPutLive();
  const openAddStage = useOpenAddStage();
  const offers = useProjectOffers(groupId);
  const mates = useProjectMateCards(groupId, true);
  // Dev's cost is a sum only of two Mates or more: one Mate's card already says its own.
  const devSums = mates.read === "known" && mates.cards.length > 1;
  const onAction = (action: PlaceRowAction) => {
    if (action.kind === "putLive") openPutLive(groupId);
    else if (action.kind === "addStage") openAddStage(groupId);
    else if (action.environmentId !== undefined) askRead(action.environmentId);
  };
  return (
    <PlacesView
      addStage={
        offers.addStage ? (
          <ul className="grid" data-settings-stage-slot="">
            <AddCard
              line="Another copy of Production, on its own address"
              onSelect={() => openAddStage(groupId)}
              title="Add a Stage"
              wide
            />
          </ul>
        ) : null
      }
      devLine={devLine}
      devMates={mates.read === "known" && mates.cards.length > 0 ? mates.cards : null}
      footer={(row) =>
        row.kind === "dev" && !devSums ? null : <PlaceFooter groupId={groupId} row={row} />
      }
      groupId={groupId}
      onAction={onAction}
      rows={rows}
      soleMate={undefined}
      unavailable={unavailable}
      when={when}
    />
  );
}

/**
 * A place card's footer: a Stage's or Production's services, Vault and cost (`placeServices`,
 * `vault`, `placeSpend`), Dev's Mates' cost (`placeTotals`). A place whose cost is not known says
 * none, never a zero.
 */
function PlaceFooter({ groupId, row }: { readonly groupId: string; readonly row: PlaceRowRead }) {
  if (row.kind === "dev") return <DevFooter groupId={groupId} />;
  if (row.page === undefined || row.git !== undefined) return null;
  return <PlaceProjectFooter projectId={row.page} />;
}

function DevFooter({ groupId }: { readonly groupId: string }) {
  const usd = useProjectSpend({ appId: groupId }).places?.devUsd;
  return (
    <PlaceFooterLine
      footer={{ facts: [], cents: usd === undefined ? undefined : Math.round(usd * 100) }}
    />
  );
}
