/**
 * The next release where a person opens it (`nextReleaseLinksOf`): everything merged and not live,
 * on the project's Stage where it has one, else on its Mates' main's previews. Its label is the
 * door to the release's own sheet, the one Release opens; a tile per service opens that service,
 * as a change's card's tiles do (`ChangeSiteTiles`). Beside the label, only what the label does
 * not say: that it holds the same as live. A Mate's app bar card, its Sites and its page draw it.
 */
import {
  nextReleaseLinksOf,
  productionSitesOf,
  type NextReleaseLinks,
  type NextReleaseStanding,
} from "@t3tools/client-runtime/data/projections/work";
import type { ChangeSites } from "@t3tools/client-runtime/zerops/changeSites";
import { LINK_WORDS, PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { Atom } from "effect/reactivity";
import { useMemo, type MouseEvent } from "react";

import { InlineButton } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useOpenReview } from "~/zerops/review";

import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";

const READING = Atom.make<NextReleaseLinks>({
  standing: undefined,
  where: { kind: "mates", reading: true, mates: [] },
});

/**
 * The next release of an application, as one of its Mates shows it (`mateProjectId`), or as its
 * project page does (`null`); reading while its application or its Mate's project is not known yet.
 */
export function useNextReleaseLinks(
  groupId: string | null | undefined,
  mateProjectId: string | null | undefined,
): NextReleaseLinks {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () =>
      orgId === null || groupId == null || mateProjectId === undefined
        ? null
        : { orgId, appId: groupId, mateProjectId },
    [groupId, mateProjectId, orgId],
  );
  return useProjection(nextReleaseLinksOf, key, READING);
}

/** The tiles of one Mate's next release: the Stage's, else its own main's previews. */
export function mateNextReleaseSites(links: NextReleaseLinks): ChangeSites | undefined {
  return links.where.kind === "stage" ? links.where.sites : links.where.mates[0]?.sites;
}

/**
 * "Next release", the press that opens its sheet (the one Release opens), never a tooltip: a label
 * before its tiles, or `inLine` a word of the line it stands in (the project page's Stage row).
 */
export function NextReleaseLabel({
  groupId,
  inLine = false,
}: {
  readonly groupId: string;
  readonly inLine?: boolean;
}) {
  const openReview = useOpenReview();
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    openReview({ kind: "release", groupId }, { from: event.currentTarget });
  };
  return inLine ? (
    <InlineButton data-next-release-door="" onClick={onClick} tone="muted">
      {LINK_WORDS.next}
    </InlineButton>
  ) : (
    <Text
      render={<InlineButton data-next-release-door="" onClick={onClick} tone="muted" />}
      variant="label"
    >
      {LINK_WORDS.next}
    </Text>
  );
}

/**
 * "Live", the press that opens the live release's own sheet (what went out, when, Roll back…),
 * before its version and since when.
 */
export function LiveLabel({
  groupId,
  tag,
  since,
}: {
  readonly groupId: string;
  readonly tag: string;
  readonly since: string | undefined;
}) {
  const openReview = useOpenReview();
  return (
    <>
      <InlineButton
        data-live-door=""
        onClick={(event) => {
          openReview({ kind: "release", groupId, tag }, { from: event.currentTarget });
        }}
        tone="muted"
      >
        {LINK_WORDS.live}
      </InlineButton>
      <Chip>{tag}</Chip>
      {since === undefined ? null : (
        <span className="min-w-0 truncate text-muted-foreground">{since}</span>
      )}
    </>
  );
}

/**
 * What the next release holds against Live, beside its label: the same as live and, where
 * `counted`, how many merged since; nothing while it is unread, and nothing before the first
 * release, where there is no Live to hold it against. `inLine`, in the size of the line it stands
 * in (the project page's rows); else in its label's.
 */
export function NextReleaseStandingWords({
  standing,
  counted = false,
  inLine = false,
}: {
  readonly standing: NextReleaseStanding | undefined;
  readonly counted?: boolean;
  readonly inLine?: boolean;
}) {
  if (standing === undefined || standing.kind === "first") return null;
  if (standing.kind === "ahead" && (!counted || standing.count === undefined)) return null;
  const words = standing.kind === "same" ? LINK_WORDS.same : LINK_WORDS.ahead(standing.count ?? 0);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {inLine ? (
        <span className="min-w-0 truncate text-muted-foreground">{words}</span>
      ) : (
        <Text truncate variant="meta">
          {words}
        </Text>
      )}
      <Chip>{standing.live}</Chip>
    </span>
  );
}

/**
 * One Mate's next release: its label and what it holds, then a tile per service. Tiles that take
 * more than the line wrap under the first tile, never under the label.
 */
export function NextReleaseLine({
  groupId,
  links,
}: {
  readonly groupId: string;
  readonly links: NextReleaseLinks;
}) {
  const sites = mateNextReleaseSites(links);
  const lead = (
    <>
      <NextReleaseLabel groupId={groupId} />
      <NextReleaseStandingWords standing={links.standing} />
    </>
  );
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="flex min-h-7 shrink-0 items-center gap-2">{lead}</span>
      {sites === undefined ? null : <ChangeSiteTiles sites={sites} />}
    </div>
  );
}

/**
 * Where a Mate's Sites open and on its page: a quiet line while its runs report may still come,
 * and says so where it has nothing merged that runs yet.
 */
export function MateNextReleaseBody({
  groupId,
  links,
}: {
  readonly groupId: string;
  readonly links: NextReleaseLinks;
}) {
  const { where } = links;
  if (where.kind === "mates" && where.mates.length === 0)
    return where.reading ? (
      <Loading className="flex h-7 items-center" label={LINK_WORDS.next} quiet shape="line" />
    ) : (
      <Text render={<p />} variant="note">
        {LINK_WORDS.nothing}
      </Text>
    );
  return <NextReleaseLine groupId={groupId} links={links} />;
}

/** A Mate's next release where its own page lists it. */
export function MateNextReleaseList({
  groupId,
  mateProjectId,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
}) {
  return (
    <MateNextReleaseBody groupId={groupId} links={useNextReleaseLinks(groupId, mateProjectId)} />
  );
}

/**
 * Under the Mate's name in its app bar card, as Production's line stands under the project's: its
 * next release, where it has one to open.
 */
export function MateNextReleaseBarLine({
  groupId,
  links,
}: {
  readonly groupId: string;
  readonly links: NextReleaseLinks;
}) {
  return (
    <div className="flex min-h-8 min-w-0 items-center px-2.5" data-mate-next-release="">
      <NextReleaseLine groupId={groupId} links={links} />
    </div>
  );
}

/**
 * Every tile of the next release, as the project page's row and the release's sheet show it: the
 * Stage's, or each Mate's main's previews, a group per Mate, which says whose where there are
 * several, so no copy is chosen in secret.
 */
export function NextReleaseTiles({ links }: { readonly links: NextReleaseLinks }) {
  const { where } = links;
  if (where.kind === "stage")
    return where.sites === undefined ? null : <ChangeSiteTiles sites={where.sites} />;
  return where.mates.map((mate) =>
    mate.sites === undefined ? null : (
      <ChangeSiteTiles
        key={mate.mateProjectId}
        lead={where.mates.length > 1 ? <Text variant="label">{mate.name}</Text> : undefined}
        sites={mate.sites}
      />
    ),
  );
}

const NO_SITES = Atom.make<ChangeSites | undefined>(undefined);

/** A row of a release's tiles, led by the place they are of: a sheet's head says whose they are. */
export function ReleaseSiteTiles({
  place,
  sites,
}: {
  readonly place: string;
  readonly sites: ChangeSites;
}) {
  return <ChangeSiteTiles lead={<Text variant="label">{place}</Text>} sites={sites} />;
}

/**
 * A release's links, one row of tiles under its sheet's title, each row led by its place. Until
 * the press, where what goes out can be tried: the next release's Stage, else each Mate's main's
 * previews (`NextReleaseTiles`). From the press on, Production's alone (`productionSitesOf`): the
 * release is Production's, so a Stage building a later merge is no step of it.
 */
export function ReleaseSites({
  groupId,
  inProduction,
}: {
  readonly groupId: string;
  readonly inProduction: boolean;
}) {
  const orgId = useAccountOrgId();
  const next = useNextReleaseLinks(groupId, null);
  const live = useProjection(
    productionSitesOf,
    orgId === null ? null : { orgId, appId: groupId, mateProjectId: null },
    NO_SITES,
  );
  const { where } = next;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2" data-release-sites="">
      {inProduction ? (
        live === undefined ? null : (
          <ReleaseSiteTiles place={PLACE_WORDS.production} sites={live} />
        )
      ) : where.kind === "stage" ? (
        where.sites === undefined ? null : (
          <ReleaseSiteTiles place={PLACE_WORDS.stage} sites={where.sites} />
        )
      ) : (
        where.mates.map((mate) =>
          mate.sites === undefined ? null : (
            <ReleaseSiteTiles
              key={mate.mateProjectId}
              place={where.mates.length > 1 ? mate.name : PLACE_WORDS.main}
              sites={mate.sites}
            />
          ),
        )
      )}
    </div>
  );
}

/** Whether a Mate has a next release to show in its app bar card: a Stage, or main's previews. */
export function showsNextRelease(links: NextReleaseLinks): boolean {
  return links.where.kind === "stage" || links.where.mates.length > 0;
}
