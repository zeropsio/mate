import type {
  PlaceRowAction,
  PlaceRowRead,
  PlaceRowsRead,
} from "@t3tools/client-runtime/data/projections/place";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { MoneyRow } from "~/components/ui/money";
import { PageBody } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { MateGrid } from "~/components/zerops/primitives/MateCard";
import { MissingPlaceLine } from "~/components/zerops/place/StageMissing";
import { PlaceRow } from "~/components/zerops/primitives/PlaceRow";

import { PlacePageLink } from "../SettingsSubPage";

/** What a place's card says under it: its services, its Vault and what it cost. */
export interface PlaceFooterFacts {
  /** "3 services", "4 Vault values": each only where it is read. */
  readonly facts: ReadonlyArray<string>;
  /** Its last 30 days' cost in whole cents; none where billing named none. */
  readonly cents: number | undefined;
  /** Some of it is left out (tokens HQ could not price): the cost is a floor, said "at least". */
  readonly atLeast?: boolean;
}

/**
 * Places, under its title on the page's rhythm: one card per place in the one place grammar
 * (`placeRows`), 12 px apart, Production first, then each Stage, then Dev with its line and its
 * Mates as cards. Each card ends with its services, Vault and cost; every card's words start 18 px
 * inside its edge, a missing place's line with them. An application with no Stage has the one quiet
 * line that says so everywhere (`StageMissing`) on a card in Stage's seat, and Production that
 * nothing runs yet has the same line in its own (`MissingPlaceLine`); Add a Stage stands after the last Stage where HQ offers another. Pure: the design
 * flows draw it with fixtures.
 */
export function PlacesView({
  groupId,
  rows,
  onAction,
  when,
  soleMate,
  devLine,
  devMates,
  stageMissing,
  addStage,
  footer,
  sites,
  held = false,
}: {
  readonly groupId: string;
  readonly rows: PlaceRowsRead;
  /**
   * Whether what decides the cards' order is still read (HQ's offer of Add a Stage, which stands
   * between Stage and Dev): the cards wait for it, so Dev is not pushed down when it lands.
   */
  readonly held?: boolean;
  readonly onAction: ((action: PlaceRowAction) => void) | undefined;
  readonly when: (at: string | undefined) => string | undefined;
  /** The Mate beside whose conversation addresses open, where the project has one. */
  readonly soleMate: string | undefined;
  /** Dev's line as the Overview's Dev row says it (`DevLine`); none while its work is read. */
  readonly devLine: ReactNode;
  /** Dev's Mates as cards with their cost; none while they are read or where there are none. */
  readonly devMates: ReactNode;
  /** The line that says there is no Stage (`StageMissing`), in the seat of the row that says so. */
  readonly stageMissing: ReactNode;
  /** `Add a Stage` after the last Stage, where HQ offers another (`projectOffers.addStage`). */
  readonly addStage: ReactNode;
  /** A place's footer: its services, Vault and cost (`PlaceFooterLine`). */
  readonly footer: (row: PlaceRowRead) => ReactNode;
  /** A place's Sites door (`PlaceDoors`) where its project is read; none: its row lists its hosts. */
  readonly sites?: ((row: PlaceRowRead) => ReactNode) | undefined;
}) {
  // The offer of another Stage stands after the last Stage that is one.
  const lastStage = [...rows.rows]
    .reverse()
    .find((row) => row.kind === "stage" && row.noStage !== true)?.id;
  return (
    <PageBody data-settings-places="">
      <Section title="Places">
        {rows.read === "reading" || held ? (
          <Loading count={3} label="Reading places" shape="rows" />
        ) : (
          rows.rows.map((row) =>
            row.noStage === true || row.notLive === true ? (
              <Card data-place-row={row.id} key={row.id} size="rows">
                {/* Its line starts where a place's name does: a row's own inset. */}
                <div className="px-3 py-1.5">
                  {row.noStage === true ? (
                    stageMissing
                  ) : (
                    <MissingPlaceLine name={row.name} words={row.state?.word ?? ""} />
                  )}
                </div>
              </Card>
            ) : (
              <div className="flex min-w-0 flex-col gap-3" key={row.id}>
                <Card
                  data-settings-place={row.kind}
                  size="rows"
                  tone={
                    row.state?.tone === "danger" || row.cause !== undefined ? "failed" : undefined
                  }
                >
                  <PlaceRow
                    addressesDoor={
                      row.page === undefined ? undefined : (
                        <PlacePageLink groupId={groupId} place={row.page} sub="addresses" />
                      )
                    }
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
                    line={row.kind === "dev" ? devLine : undefined}
                    mateProjectId={soleMate}
                    onAction={onAction}
                    row={row}
                    sites={sites?.(row)}
                    when={when}
                  />
                  {row.kind === "dev" && devMates !== null && devMates !== undefined ? (
                    <div className="border-t border-border p-3" data-settings-dev-mates="">
                      <MateGrid nested>{devMates}</MateGrid>
                    </div>
                  ) : null}
                  {footer(row)}
                </Card>
                {row.id === lastStage ? addStage : null}
              </div>
            ),
          )
        )}
      </Section>
    </PageBody>
  );
}

/**
 * A place card's last line: its services and Vault, then its last 30 days' cost. While they are
 * read it holds its line, so the card does not grow when they land.
 */
export function PlaceFooterLine({
  footer,
  reading = false,
}: {
  readonly footer: PlaceFooterFacts;
  /** Whether its facts are still read. */
  readonly reading?: boolean;
}) {
  if (footer.facts.length === 0 && footer.cents === undefined && !reading) return null;
  return (
    <div
      className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 border-t border-border px-3 py-2.5"
      data-place-footer=""
    >
      {footer.facts.length === 0 && reading ? (
        <Skeleton className="my-0.5 h-3 w-40" still surface="card" />
      ) : (
        <Text variant="meta">{footer.facts.join(" · ")}</Text>
      )}
      {footer.cents === undefined ? null : (
        <Text className="whitespace-nowrap" data-place-spend="" variant="meta">
          {footer.atLeast === true ? "at least " : ""}
          <MoneyRow usd={footer.cents / 100} /> last 30 days
        </Text>
      )}
    </div>
  );
}
