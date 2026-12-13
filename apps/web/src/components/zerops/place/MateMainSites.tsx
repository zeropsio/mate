/**
 * A Mate's own stable links: its main's previews (`mateMainSitesOf`), drawn as a change's card
 * draws where the change runs (`ChangeSiteTiles`): one part's tile named "Main's preview", several
 * after that word by part, each opening only while it runs main, a flat tile while it builds or
 * after it did not build. Its card's Sites on the project page, its own page and its card in the
 * app bar show this one answer; its Drafts and its crewmates' copies are their tasks' to open.
 */
import {
  mateMainSitesOf,
  type MateMainSitesRead,
} from "@t3tools/client-runtime/data/projections/work";
import type { ChangeSites } from "@t3tools/client-runtime/zerops/changeSites";
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";

const READING = Atom.make<MateMainSitesRead>({ reading: true, sites: undefined });

/**
 * A Mate's main's previews, as its runs report and its application's main heads say; reading
 * while its application or its project is not known yet.
 */
export function useMateMainSites(
  groupId: string | null | undefined,
  mateProjectId: string | null | undefined,
): MateMainSitesRead {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () =>
      orgId === null || groupId == null || mateProjectId == null
        ? null
        : { orgId, appId: groupId, mateProjectId },
    [groupId, mateProjectId, orgId],
  );
  return useProjection(mateMainSitesOf, key, READING);
}

/**
 * The tiles where a Mate's Sites open and on its page: a quiet line while its runs report may
 * still come, and says so where it names no main's preview yet.
 */
export function MateMainSitesBody({ read }: { readonly read: MateMainSitesRead }) {
  if (read.sites !== undefined) return <ChangeSiteTiles sites={read.sites} />;
  return read.reading ? (
    <Loading className="flex h-7 items-center" label={PLACE_WORDS.main} quiet shape="line" />
  ) : (
    <Text render={<p />} variant="note">
      {MAIN_PREVIEW_WORDS.none}
    </Text>
  );
}

/** A Mate's main's previews where its own page lists them. */
export function MateMainSitesList({
  groupId,
  mateProjectId,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
}) {
  return <MateMainSitesBody read={useMateMainSites(groupId, mateProjectId)} />;
}

/**
 * Under the Mate's name in its app bar card, as Production's line stands under the project's: its
 * main's previews, where it has any.
 */
export function MateMainSitesLine({ sites }: { readonly sites: ChangeSites }) {
  return (
    <div className="flex min-h-8 min-w-0 items-center ps-2.5" data-mate-main-sites="">
      <ChangeSiteTiles sites={sites} />
    </div>
  );
}
