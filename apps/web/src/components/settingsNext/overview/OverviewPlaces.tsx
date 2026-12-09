import { useAtomValue } from "@effect/atom-react";
import type { PlaceRowAction, PlaceRowsRead } from "@t3tools/client-runtime/data/projections/place";
import type { DevWorkRead } from "@t3tools/client-runtime/data/devWork";
import { Link } from "@tanstack/react-router";

import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { DevLine, DraftRow } from "~/components/zerops/primitives/DraftRow";
import { PlaceRow } from "~/components/zerops/primitives/PlaceRow";
import { PreviewRow } from "~/components/zerops/primitives/PreviewRow";
import { placeRowsAtom } from "~/zerops/applicationFlow";
import { useOpenAddStage, useOpenPutLive } from "~/zerops/placeSheet";

import { OverviewStandInRow } from "./Overview";

/**
 * Where the project runs, as one card of rows in one grammar (`placeRows`): Production, then the
 * Stages, then Dev with each Mate's work under it. Its actions run where HQ offers them.
 */
export function OverviewPlaces({
  askRead,
  dev,
  groupId,
  soleMate,
  unavailable,
  when,
}: {
  /** Dev's work (`devWork`); none while the Mates are read. */
  readonly dev: DevWorkRead | undefined;
  readonly groupId: string;
  readonly soleMate: string | undefined;
  /** Asks for read access to a place the reader cannot reach. */
  readonly askRead: (projectId: string) => void;
  /** The project's places could not be read, so none will arrive. */
  readonly unavailable: boolean;
  /** Moments on the reader's clock (`useAddressTime`). */
  readonly when: (at: string | undefined, prefix?: string) => string | undefined;
}) {
  const rows = useAtomValue(placeRowsAtom(groupId));
  const openPutLive = useOpenPutLive();
  const openAddStage = useOpenAddStage();
  return (
    <OverviewPlacesView
      dev={dev}
      groupId={groupId}
      onAction={(action) => {
        if (action.kind === "putLive") openPutLive(groupId);
        else if (action.kind === "addStage") openAddStage(groupId);
        else if (action.environmentId !== undefined) askRead(action.environmentId);
      }}
      rows={rows}
      soleMate={soleMate}
      unavailable={unavailable}
      when={when}
    />
  );
}

const PLACES_UNAVAILABLE = "Places are unavailable";

/** The Places card over its answer: pure, so the design flows draw it with fixtures. */
export function OverviewPlacesView({
  dev,
  groupId,
  onAction,
  rows,
  soleMate,
  unavailable,
  when,
}: {
  readonly dev: DevWorkRead | undefined;
  readonly groupId: string;
  readonly onAction: ((action: PlaceRowAction) => void) | undefined;
  readonly rows: PlaceRowsRead;
  readonly soleMate: string | undefined;
  readonly unavailable: boolean;
  readonly when: (at: string | undefined, prefix?: string) => string | undefined;
}) {
  const placesLink = (
    <Link params={{ groupId }} search={{ tab: "places" }} to="/group/$groupId/settings" />
  );
  return (
    <Section
      open={<Link params={{ groupId }} search={{ tab: "places" }} to="/group/$groupId/settings" />}
      title="Places"
    >
      <Card
        data-zerops-surface="overview-places"
        size="rows"
        tone={rows.failed ? "failed" : undefined}
      >
        {rows.read === "reading" && unavailable ? (
          <Row size="sm" title={PLACES_UNAVAILABLE} />
        ) : rows.read === "reading" ? (
          <Loading label="Places" shape="rows">
            <OverviewStandInRow lead />
            <OverviewStandInRow lead />
            <OverviewStandInRow lead />
          </Loading>
        ) : (
          <List>
            {rows.rows.map((row) =>
              row.kind === "dev" ? (
                <PlaceRow
                  door={placesLink}
                  groupId={groupId}
                  key={row.id}
                  line={dev === undefined ? undefined : <DevLine dev={dev} />}
                  row={row}
                  when={when}
                >
                  {dev === undefined || dev.drafts.length + dev.previews.length === 0 ? null : (
                    <div className="relative z-10 -mt-1.5 grid min-w-0 ps-4 pb-1">
                      {dev.drafts.map((draft) => (
                        <DraftRow
                          draft={draft}
                          face
                          groupId={groupId}
                          key={draft.key}
                          together={dev.together}
                        />
                      ))}
                      {dev.previews.map((preview) => (
                        <PreviewRow face groupId={groupId} key={preview.key} preview={preview} />
                      ))}
                    </div>
                  )}
                </PlaceRow>
              ) : (
                <PlaceRow
                  door={
                    row.page === undefined ? undefined : (
                      <Link
                        params={{ groupId }}
                        search={{ tab: "places", place: row.page }}
                        to="/group/$groupId/settings"
                      />
                    )
                  }
                  groupId={groupId}
                  key={row.id}
                  mateProjectId={soleMate}
                  onAction={onAction}
                  row={row}
                  when={when}
                />
              ),
            )}
          </List>
        )}
      </Card>
    </Section>
  );
}
