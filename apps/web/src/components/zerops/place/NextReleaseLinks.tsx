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
  releaseEffectPartsOf,
  type NextReleaseLinks,
  type NextReleaseStanding,
} from "@t3tools/client-runtime/data/projections/work";
import {
  withEffectParts,
  type ChangeSites,
  type ReleaseEffectParts,
} from "@t3tools/client-runtime/zerops/changeSites";
import {
  LINK_WORDS,
  matePreviewWords,
  PLACE_STOP,
  PLACE_WORDS,
  WORK_CARD_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { Atom } from "effect/reactivity";
import { useMemo, type MouseEvent } from "react";

import { InlineButton } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useOpenNextRelease } from "~/zerops/putLive";
import { useOpenReview } from "~/zerops/review";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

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
  const viewer = useZeropsSession().activeOrganization ?? undefined;
  const key = useMemo(
    () =>
      orgId === null || groupId == null || mateProjectId === undefined
        ? null
        : { orgId, appId: groupId, mateProjectId, viewer },
    [groupId, mateProjectId, orgId, viewer],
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
  const openNextRelease = useOpenNextRelease(groupId);
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    openNextRelease(event.currentTarget);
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
 * `counted`, how many merged since — or, where the newest release went out partly, how many are
 * not live yet beside that release and its parts; nothing while it is unread, and nothing before
 * the first release, where there is no Live to hold it against, unless that one went out partly.
 * `inLine`, in the size of the line it stands in (the project page's rows); else in its label's.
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
  if (standing === undefined) return null;
  if (standing.kind !== "same" && (!counted || standing.count === undefined)) return null;
  // A release that went out partly is named with its parts: Live alone would read as if it never ran.
  const partly = standing.kind === "same" ? undefined : standing.partly;
  if (standing.kind === "first" && partly === undefined) return null;
  const words =
    standing.kind === "same"
      ? LINK_WORDS.same
      : partly !== undefined
        ? LINK_WORDS.waiting(standing.count ?? 0)
        : LINK_WORDS.ahead(standing.count ?? 0);
  const chip =
    partly !== undefined
      ? LINK_WORDS.partly(partly.tag, partly.live, partly.of)
      : standing.kind === "first"
        ? undefined
        : standing.live;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {inLine ? (
        <span className="min-w-0 truncate text-muted-foreground">{words}</span>
      ) : (
        <Text truncate variant="meta">
          {words}
        </Text>
      )}
      {chip === undefined ? null : <Chip>{chip}</Chip>}
    </span>
  );
}

/** A change a release carries, by its `#N` in Merged's ink: how every release surface leads with it. */
export function ReleaseChangeChip({ number }: { readonly number: number }) {
  return (
    <Chip form="change" ink={{ stop: PLACE_STOP.stage }}>
      {WORK_CARD_WORDS.number(number)}
    </Chip>
  );
}

/** At most this many changes stand with their titles beside the label; more stand by `#N` alone. */
const CARRIES_TITLED = 2;

/**
 * What the first release carries, beside its label in the line it stands in: each change by its
 * `#N` (`ReleaseChangeChip`), with its title where the line has room (a few changes, and a line
 * wide enough), and a commit no change landed by its subject. Before the first release there is
 * no Live to say what it holds against, so it says what goes out.
 */
export function NextReleaseCarries({
  rows,
}: {
  readonly rows: ReadonlyArray<{
    readonly key: string;
    readonly title: string;
    readonly change: { readonly number: number } | undefined;
  }>;
}) {
  if (rows.length === 0) return null;
  const titled = rows.length <= CARRIES_TITLED;
  return (
    <span
      className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1"
      data-next-release-carries=""
    >
      {rows.map((row) =>
        row.change !== undefined && !titled ? (
          <ReleaseChangeChip key={row.key} number={row.change.number} />
        ) : (
          <span className="flex min-w-0 items-center gap-1.5" key={row.key}>
            {row.change === undefined ? null : <ReleaseChangeChip number={row.change.number} />}
            <span
              className={cn(
                "min-w-0 truncate text-muted-foreground",
                row.change !== undefined && "@max-md/place:hidden",
              )}
            >
              {row.title}
            </span>
          </span>
        ),
      )}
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
      {sites === undefined ? null : <ChangeSiteTiles parts={sites.changed} place={sites.place} />}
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
 * Every tile of the next release: the Stage's, or each Mate's main's previews, a row per Mate. Where
 * there are several, each row says whose ("Juno's preview"), so no copy is chosen in secret; `led`
 * (the release's sheet) leads every row with its place, a single Mate's with "Main's preview".
 */
export function NextReleaseTiles({
  links,
  led = false,
}: {
  readonly links: NextReleaseLinks;
  readonly led?: boolean;
}) {
  const { where } = links;
  if (where.kind === "stage")
    return where.sites === undefined ? null : (
      <ChangeSiteTiles
        lead={led ? placeLabel(PLACE_WORDS.stage) : undefined}
        parts={where.sites.changed}
        place={where.sites.place}
      />
    );
  const several = where.mates.length > 1;
  return where.mates.map((mate) =>
    mate.sites === undefined ? null : (
      <ChangeSiteTiles
        key={mate.mateProjectId}
        lead={
          several
            ? placeLabel(matePreviewWords(mate.name))
            : led
              ? placeLabel(PLACE_WORDS.main)
              : undefined
        }
        parts={mate.sites.changed}
        place={mate.sites.place}
      />
    ),
  );
}

const placeLabel = (place: string) => <Text variant="label">{place}</Text>;

const NO_SITES = Atom.make<ChangeSites | undefined>(undefined);
const NO_EFFECT_PARTS = Atom.make<ReleaseEffectParts | undefined>(undefined);

/**
 * A release's links, one row of tiles under its sheet's title, each row led by its place. Until
 * the press, where what goes out can be tried: the next release's Stage, else each Mate's main's
 * previews (`NextReleaseTiles`). From the press on, Production's alone (`productionSitesOf`), with
 * each service the release creates or changes there beside them (`releaseEffectPartsOf`): the
 * release is Production's, so a Stage building a later merge is no step of it.
 */
export function ReleaseSites({
  groupId,
  inProduction,
  tag,
}: {
  readonly groupId: string;
  readonly inProduction: boolean;
  /** The release the sheet follows. */
  readonly tag: string;
}) {
  const orgId = useAccountOrgId();
  const next = useNextReleaseLinks(groupId, null);
  const doors = useProjection(
    productionSitesOf,
    orgId === null ? null : { orgId, appId: groupId, mateProjectId: null },
    NO_SITES,
  );
  const effects = useProjection(
    releaseEffectPartsOf,
    orgId === null ? null : { orgId, appId: groupId, tag },
    NO_EFFECT_PARTS,
  );
  const live = useMemo(
    () =>
      effects === undefined
        ? doors
        : withEffectParts(doors, [...effects.created, ...effects.changed]),
    [doors, effects],
  );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2" data-release-sites="">
      {inProduction ? (
        live === undefined ? null : (
          <ChangeSiteTiles
            lead={placeLabel(PLACE_WORDS.production)}
            parts={live.changed}
            place={live.place}
          />
        )
      ) : (
        <NextReleaseTiles led links={next} />
      )}
    </div>
  );
}

/** Whether a Mate has a next release to show in its app bar card: a Stage, or main's previews. */
export function showsNextRelease(links: NextReleaseLinks): boolean {
  return links.where.kind === "stage" || links.where.mates.length > 0;
}
