/**
 * The side panel's Changes for a Mate's merged app: the changes merged and not released yet, then
 * what the release Production runs brought, each a row that opens its change's sheet. It reads HQ
 * alone (`mergedAppChanges`), so it opens while the Mate is stopped; nothing yet, reading and
 * failed are each said on the page.
 */
import {
  mergedAppChanges,
  type MergedAppChange,
  type MergedAppChanges,
} from "@t3tools/client-runtime/data/projections/work";
import { WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { agoWords } from "@t3tools/shared/timeWords";
import { Atom } from "effect/reactivity";
import { ChevronRightIcon, FileDiffIcon } from "lucide-react";

import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { StopGlyph } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useNowMs } from "~/zerops/useNowMs";
import { useOpenReview } from "~/zerops/review";

import { Button } from "~/components/ui/button";
import { TabCount } from "~/components/ui/tab-strip";
import {
  ReviewFiles,
  type AheadFiles,
  type LineNote,
} from "~/components/zerops/review/ZeropsReviewSurface";
import { useCopyAheadOfDrafts, type ChangeConversation } from "~/zerops/useChangeCopyAhead";

import { PanelEmpty, PanelFailure, PanelReading } from "./PanelPageParts";

/** The merged app's own list reads no diff from HQ: only its copy's group has lines. */
const NOTHING_OF_HQ = () => ({ kind: "read", file: undefined, cut: false }) as const;

const UNREAD = Atom.make<MergedAppChanges>({ kind: "reading" });

/** The merged app's lists' words. */
export const MERGED_CHANGES_WORDS = {
  merged: "Merged, waits for a release",
  live: (tag: string) => `Live in ${tag}`,
  nothing: "Nothing merged yet",
  nothingLine: "Merge a Draft and it stands here until you release it.",
  openDraft: (number: number) => `Open #${String(number)}`,
  failed: "The changes didn't load.",
  failedWhy: "HQ isn't answering.",
} as const;

/** The merged app's Changes, read from HQ for the Mate's application. */
export function MergedChanges({
  groupId,
  newestDraft,
  onOpenDraft,
  copy,
  onLineNote,
}: {
  readonly groupId: string;
  /** The Mate's newest open Draft, which nothing merged yet offers to open; none without one. */
  readonly newestDraft: number | undefined;
  readonly onOpenDraft: (number: number) => void;
  /** The conversation's code on the Mate's computer: what it holds that no Draft does. */
  readonly copy: ChangeConversation["copy"];
  readonly onLineNote: ((note: LineNote) => void) | undefined;
}) {
  const orgId = useAccountOrgId();
  const read = useProjection(
    mergedAppChanges,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD,
  );
  const openReview = useOpenReview();
  const ahead = useCopyAheadOfDrafts(copy);
  return (
    <MergedChangesView
      ahead={ahead}
      changes={read}
      newestDraft={newestDraft}
      onLineNote={onLineNote}
      onOpen={(number, from) => openReview({ kind: "change", groupId, number }, { from })}
      onOpenDraft={onOpenDraft}
    />
  );
}

/** How many changes wait for a release on the merged app's Changes: its tab's count. */
export function MergedChangesCount({ groupId }: { readonly groupId: string }) {
  const orgId = useAccountOrgId();
  const read = useProjection(
    mergedAppChanges,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD,
  );
  return read.kind !== "read" || read.merged.length === 0 ? null : (
    <TabCount>{read.merged.length}</TabCount>
  );
}

/** The lists as they are drawn, from what HQ said; a row's press opens its change. */
export function MergedChangesView({
  changes,
  onOpen,
  ahead,
  newestDraft,
  onOpenDraft,
  onLineNote,
  now: shownNow,
}: {
  readonly changes: MergedAppChanges;
  readonly onOpen: (number: number, from: HTMLElement) => void;
  /** What the Mate's copy holds that no Draft does, its own group first. */
  readonly ahead?: AheadFiles | undefined;
  readonly newestDraft?: number | undefined;
  readonly onOpenDraft?: ((number: number) => void) | undefined;
  readonly onLineNote?: ((note: LineNote) => void) | undefined;
  /** A still picture's clock; the shared minute clock where none. */
  readonly now?: number | undefined;
}) {
  const clock = useNowMs(shownNow === undefined);
  const now = shownNow ?? clock;
  if (changes.kind === "reading") return <PanelReading label="What the merged app holds" />;
  if (changes.kind === "unavailable")
    return (
      <PanelFailure cause={MERGED_CHANGES_WORDS.failed} why={MERGED_CHANGES_WORDS.failedWhy} />
    );
  const { merged, live } = changes;
  const aheadGroup =
    ahead === undefined ? null : (
      <ReviewFiles ahead={ahead} comment={onLineNote} diffOf={NOTHING_OF_HQ} files={[]} />
    );
  if (merged.length === 0 && (live === undefined || live.changes.length === 0))
    return aheadGroup === null ? (
      <PanelEmpty
        action={
          newestDraft === undefined || onOpenDraft === undefined ? undefined : (
            <Button onClick={() => onOpenDraft(newestDraft)} size="sm" variant="secondary">
              {MERGED_CHANGES_WORDS.openDraft(newestDraft)}
            </Button>
          )
        }
        mark={<FileDiffIcon />}
        title={MERGED_CHANGES_WORDS.nothing}
      >
        {MERGED_CHANGES_WORDS.nothingLine}
      </PanelEmpty>
    ) : (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-5 pb-8 max-sm:px-4">
        {aheadGroup}
      </div>
    );
  const list = (rows: ReadonlyArray<MergedAppChange>, stop: 3 | 4) => (
    <Card size="rows" variant="flat">
      {rows.map((row) => (
        <Row
          data-merged-change={row.number}
          key={row.number}
          lead={<StopGlyph label={WORK_PHASE_WORDS[stop]} stop={stop} />}
          meta={
            <span className="flex items-center gap-2">
              {agoWords(row.at, now, { style: "bare" })}
              <ChevronRightIcon aria-hidden="true" className="size-4" />
            </span>
          }
          onClick={(event) => onOpen(row.number, event.currentTarget)}
          pressable
          render={<button type="button" />}
          size="sm"
          title={
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="truncate">{row.title}</span>
              <span className="shrink-0 text-muted-foreground">{`#${String(row.number)}`}</span>
            </span>
          }
        />
      ))}
    </Card>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-5 pb-8 max-sm:px-4">
      <div className="grid grid-cols-1 gap-7">
        {aheadGroup}
        {merged.length === 0 ? null : (
          <section className="grid grid-cols-1 gap-2">
            <Text render={<h3 />} variant="label">
              {MERGED_CHANGES_WORDS.merged}
            </Text>
            {list(merged, 3)}
          </section>
        )}
        {live === undefined || live.changes.length === 0 ? null : (
          <section className="grid grid-cols-1 gap-2">
            <Text render={<h3 />} variant="label">
              {MERGED_CHANGES_WORDS.live(live.tag)}
            </Text>
            {list(live.changes, 4)}
          </section>
        )}
      </div>
    </div>
  );
}
