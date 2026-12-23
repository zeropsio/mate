import { useAtomValue } from "@effect/atom-react";
import { formatCents } from "@t3tools/shared/usageFormat";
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
import { DevLine } from "~/components/zerops/primitives/DevLine";
import { PlaceDoors } from "~/components/zerops/place/PlaceDoors";
import { StageMissing } from "~/components/zerops/place/StageMissing";
import { placeRowsAtom } from "~/zerops/applicationFlow";
import { useFrontDoorAsk } from "~/zerops/frontDoorAsk";
import { useOpenAddStage } from "~/zerops/placeSheet";
import { useProjectOffers } from "~/zerops/projectDoor";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";

import { useProjectMateCards } from "../mates/MatesSection";
import type { PlaceSubPageId, SettingsSearch } from "../settingsNext.logic";
import { PlacePage, PlaceProjectFooter } from "./PlacePage";
import { placeSubPage } from "./places.logic";
import { PlaceSubPage } from "./PlaceSubPage";
import { PlaceFooterLine, PlacesView } from "./PlacesView";

/**
 * The Places tab: every place as one card (`PlacesView`), a place's own page (`PlacePage`), or
 * one of its Addresses and Vault pages (`PlaceSubPage`). Each place's action runs where HQ offers
 * it; Add stage, on the card that says there is no Stage, opens its sheet over Places. Put it live
 * is production's own row's, on the project's card and page.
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
  const frontDoor = useFrontDoorAsk(groupId);
  const rows = useAtomValue(placeRowsAtom(groupId, frontDoor.asker));
  if (place !== undefined && sub !== undefined)
    return (
      <PlaceSubPage
        addresses={addresses}
        groupId={groupId}
        page={placeSubPage(rows.read, rows.rows, place)}
        place={place}
        sub={sub}
      />
    );
  if (place !== undefined)
    return <PlacePage groupId={groupId} place={place} rows={rows} when={when} />;
  return (
    <PlacesCards
      askFrontDoor={frontDoor.ask}
      askRead={askRead}
      devLine={<PlacesDevLine application={application} groupId={groupId} />}
      groupId={groupId}
      rows={rows}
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
  askFrontDoor,
  askRead,
  groupId,
  rows,
  when,
}: {
  readonly devLine: ReactNode;
  /** Writes the asked Mate's composer with the place's parts (`useFrontDoorAsk`). */
  readonly askFrontDoor: (action: PlaceRowAction) => void;
  readonly askRead: (projectId: string) => void;
  readonly groupId: string;
  readonly rows: PlaceRowsRead;
  readonly when: (at: string | undefined) => string | undefined;
}) {
  const openAddStage = useOpenAddStage();
  const offers = useProjectOffers(groupId);
  // Only the project's rename or deletion holds a Stage's add; another Stage being created holds none.
  const { held, adding } = useEnvironmentCreationActivity();
  const mates = useProjectMateCards(groupId, true);
  // Dev's cost is a sum only of two Mates or more: one Mate's card already says its own.
  const devSums = mates.read === "known" && mates.cards.length > 1;
  const onAction = (action: PlaceRowAction) => {
    if (action.kind === "askFrontDoor") askFrontDoor(action);
    else if (action.environmentId !== undefined) askRead(action.environmentId);
  };
  return (
    <PlacesView
      stageMissing={
        <StageMissing
          adding={adding.get(groupId) === "stage"}
          blocked={held.get(groupId)}
          onAdd={offers.addStage ? () => openAddStage(groupId) : undefined}
        />
      }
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
      held={offers.app === undefined}
      onAction={onAction}
      rows={rows}
      soleMate={undefined}
      sites={(row) =>
        row.kind === "dev" || row.projectId === undefined ? undefined : (
          <PlaceDoors name={row.name} place={{ groupId, environmentId: row.id }} />
        )
      }
      when={when}
    />
  );
}

/**
 * A place card's footer: a Stage's or Production's services, Vault and cost (`placeServices`,
 * `vault`, `placeSpend`), Dev's Mates' computers and model tokens (`placeTotals`). A place whose cost is not known says
 * none, never a zero.
 */
function PlaceFooter({ groupId, row }: { readonly groupId: string; readonly row: PlaceRowRead }) {
  if (row.kind === "dev") return <DevFooter groupId={groupId} />;
  if (row.page === undefined || row.git !== undefined) return null;
  return <PlaceProjectFooter projectId={row.page} />;
}

/**
 * Dev's cost: its Mates' computers and the model tokens they spent, in cents shared from its total;
 * "at least" where HQ could not price some of the tokens, since the figure leaves those out.
 */
function DevFooter({ groupId }: { readonly groupId: string }) {
  const { state, places } = useProjectSpend({ appId: groupId });
  const cents = places?.devCents;
  const atLeast = state.kind === "loaded" && state.series.tokensUnpriced;
  const facts =
    cents === undefined || (cents.tokens === 0 && !atLeast)
      ? []
      : [
          `Mate computers ${formatCents(cents.computers)}`,
          `Model tokens ${atLeast ? "at least " : ""}${formatCents(cents.tokens)}`,
        ];
  return (
    <PlaceFooterLine
      footer={{ facts, cents: cents?.total, atLeast }}
      reading={state.kind === "loading"}
    />
  );
}
