/**
 * *Where it runs* (`zerops/whereItRuns`): main as GitHub or HQ keeps it, each Mate's merged app and
 * each Draft Preview with the main it was built on, one quiet line each, drawn the same on the
 * project page (around its Production and Stage) and in a Mate's merged app.
 */
import {
  mateMainPreviewOf,
  whereItRunsOf,
  type MateMainPreviewRead,
  type WhereItRuns,
} from "@t3tools/client-runtime/data/projections/work";
import { shortCommit } from "@t3tools/client-runtime/zerops";
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { whereRowWords, type WhereRow } from "@t3tools/client-runtime/zerops/whereItRuns";
import { Atom } from "effect/reactivity";
import { Fragment, useMemo } from "react";

import { useNowMinute } from "~/hooks/useNowMinute";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

/** One row: its name, then its facts after a dot each, cut before they run under the line's end. */
export function WhereRowLine({ row }: { readonly row: WhereRow }) {
  const minute = useNowMinute();
  const words =
    row.moved === undefined ? row.words : whereRowWords(row, Date.parse(`${minute}:00Z`));
  return (
    <div
      className="flex min-h-8 min-w-0 flex-wrap items-center gap-x-1.5 text-body"
      data-zerops-where={row.kind}
    >
      <span className="shrink-0 font-medium text-foreground">{row.title}</span>
      {words.map((word, index) => (
        <Fragment key={`${String(index)}:${word}`}>
          <span aria-hidden="true" className="text-muted-foreground">
            ·
          </span>
          <span className="min-w-0 text-muted-foreground">{word}</span>
        </Fragment>
      ))}
    </div>
  );
}

const NOWHERE = Atom.make<WhereItRuns>({ main: [], mates: [], drafts: [] });

/** Main's rows, the Mates with a merged app and the Draft Previews' (a Mate's own where `mateProjectId` is given). */
export function useWhereRows(groupId: string, mateProjectId?: string): WhereItRuns {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () =>
      orgId === null
        ? null
        : { orgId, appId: groupId, ...(mateProjectId === undefined ? {} : { mateProjectId }) },
    [groupId, mateProjectId, orgId],
  );
  return useProjection(whereItRunsOf, key, NOWHERE);
}

/** A merged app's own words: the commit it runs, and how it stands against main. */
export function mergedAppRow(read: MateMainPreviewRead, titled: boolean): WhereRow | undefined {
  if (read.name === "" || read.standing === "reading") return undefined;
  const title = titled ? MAIN_PREVIEW_WORDS.title(read.name) : MAIN_PREVIEW_WORDS.section;
  const commits = (read.commits ?? []).map(shortCommit).join(", ");
  const standing =
    read.standing === "current"
      ? MAIN_PREVIEW_WORDS.current
      : read.standing === "behind"
        ? read.behindBy === undefined
          ? MAIN_PREVIEW_WORDS.behind
          : MAIN_PREVIEW_WORDS.behindBy(read.behindBy)
        : read.standing === "none"
          ? MAIN_PREVIEW_WORDS.notRunning
          : undefined;
  return {
    key: `merged:${read.name}`,
    kind: "merged",
    title,
    words: [...(commits === "" ? [] : [commits]), ...(standing === undefined ? [] : [standing])],
  };
}

const READING = Atom.make<MateMainPreviewRead>({
  name: "",
  standing: "reading",
  sites: undefined,
  mayUpdate: false,
});

/** A Mate's merged app as one row of the project page's block. */
export function MergedAppLine({
  groupId,
  mateProjectId,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
}) {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null ? null : { orgId, appId: groupId, mateProjectId }),
    [groupId, mateProjectId, orgId],
  );
  const row = mergedAppRow(useProjection(mateMainPreviewOf, key, READING), true);
  return row === undefined ? null : <WhereRowLine row={row} />;
}
