/**
 * What woke a turn nobody wrote to, quoted inside it under its head as a reply quotes what it
 * answers: a bar on its left, the sender, and what happened. HQ's notice about a Draft has the
 * Draft's number as its sender ("#15 Its build failed."), as a merged Draft's wake does ("#32 It
 * merged."); background work says itself. While the turn still runs on a failure, the bar and the
 * words wear the failed ink; once it ends, they are quiet. A comment ("#3 has a new comment.") is no failure.
 */
import { noticeQuote, type NoticeKey } from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { DraftChip } from "./DraftChip";
import type { RunWoke } from "./timelineRows/row";

/** Outside an account the notice's words are not read: its Draft's number stands alone. */
const NO_WORDS = Atom.make("");

export function RunWokeQuote({
  woke,
  live,
}: {
  readonly woke: RunWoke;
  /** The turn still runs: a failure that woke it stands. */
  readonly live: boolean;
}) {
  if (woke.kind === "notice") return <NoticeQuote about={woke.about} live={live} />;
  if (woke.kind === "merged")
    return (
      <Quote failed={false}>
        <DraftChip draft={woke.draft} />
        <span className="min-w-0 truncate">{RUN_WOKE_MERGED}</span>
      </Quote>
    );
  return (
    <Quote failed={live && woke.failed}>
      <span className="min-w-0 truncate">{woke.said}</span>
    </Quote>
  );
}

/** What a merged Draft's wake says after the Draft's number. */
const RUN_WOKE_MERGED = "It merged.";

function NoticeQuote({
  about,
  live,
}: {
  readonly about: NoticeKey["about"];
  readonly live: boolean;
}) {
  const orgId = useAccountOrgId();
  // While its turn works, its Draft's card stands right over it with the reason whole.
  const words = useProjection(
    noticeQuote,
    orgId === null ? null : { orgId, about, cardSays: live },
    NO_WORDS,
  );
  return (
    <Quote failed={live && !("commentId" in about)}>
      {"service" in about ? null : (
        <DraftChip draft={{ appId: about.appId, number: about.number }} />
      )}
      <span className="min-w-0 truncate">{words}</span>
    </Quote>
  );
}

function Quote({ failed, children }: { readonly failed: boolean; readonly children: ReactNode }) {
  return (
    <div
      className={cn(
        "mt-2 flex min-w-0 items-center gap-1.5 border-s-2 py-0.5 ps-2.5 text-line",
        failed
          ? "border-status-failed-text text-status-failed-text"
          : "border-foreground/18 text-muted-foreground",
      )}
      data-run-woke={failed ? "standing" : ""}
    >
      {children}
    </div>
  );
}
