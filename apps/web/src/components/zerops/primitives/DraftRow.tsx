import type { DevDraft, DevWorkRead } from "@t3tools/client-runtime/data/devWork";
import { DEV_WORK_WORDS } from "@t3tools/client-runtime/data/devWork";
import { GitPullRequestIcon } from "lucide-react";
import { Fragment } from "react";

import { InlineButton } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { StatusMark } from "~/components/ui/status-mark";
import { AddressLink } from "~/components/zerops/addresses/AddressLink";
import { useOpenReview } from "~/zerops/review";

import { MateFace } from "./MateFace";

/**
 * What every Draft of a list shares (`devWork.together`), as the list's head says it once after its
 * own words: "· ● none can merge: GitHub disconnected · none on an address now". Nothing where
 * the Drafts share nothing.
 */
export function DraftsTogether({
  after = true,
  together,
}: {
  /** It follows the head's own words, after a dot; off where it is the head's whole line. */
  readonly after?: boolean;
  readonly together: DevWorkRead["together"];
}) {
  const { state, noAddress } = together;
  const parts = [
    ...(state === undefined ? [] : [<StatusMark key="state" state={state} />]),
    ...(noAddress ? [<span key="address">{DEV_WORK_WORDS.noneOnAddress}</span>] : []),
  ];
  return parts.map((part, at) =>
    at === 0 && !after ? (
      <Fragment key={part.key}>{part}</Fragment>
    ) : (
      // The dot travels with what it leads, so no line ends on it.
      <span className="flex min-w-0 items-baseline gap-x-1.5" key={part.key}>
        <span aria-hidden="true">·</span>
        {part}
      </span>
    ),
  );
}

/** Dev's line (`devWork`): how many Mates and Drafts are open, then what every Draft shares. */
export function DevLine({ dev }: { readonly dev: DevWorkRead }) {
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
      <span>{dev.line}</span>
      <DraftsTogether together={dev.together} />
    </span>
  );
}

/**
 * One open Draft in any list of work (`devWork`): its Mate's face where the list holds several
 * Mates' work, `#n` and its title, wrapping on a phone and never cut; under it where it stands and
 * where to try it, less what its list says once for every Draft (`together`). The row opens the
 * Draft's sheet, as every row that names a change does; its host opens beside its Mate's
 * conversation (`AddressLink`).
 */
export function DraftRow({
  draft,
  face = false,
  groupId,
  together,
}: {
  readonly draft: DevDraft;
  /** Lead with its Mate's face: the list holds several Mates' work. */
  readonly face?: boolean;
  readonly groupId: string;
  readonly together: DevWorkRead["together"];
}) {
  const openReview = useOpenReview();
  const state = together.state === undefined ? draft.state : undefined;
  const host = together.noAddress ? undefined : draft.host;
  const line =
    state === undefined && (host === undefined || host.kind === "unknown") ? undefined : (
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
        {state === undefined ? null : <StatusMark state={state} />}
        {host?.kind === "open" ? (
          // Over the row's own press, so the address opens itself.
          <span className="relative z-10 flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1.5">
            <span className="whitespace-nowrap">{DEV_WORK_WORDS.tryIt}</span>
            <AddressLink
              address={{
                url: host.url,
                place: "draft",
                groupId,
                mateProjectId: draft.mate.projectId,
              }}
              host={host.host}
            />
          </span>
        ) : host?.kind === "none" ? (
          <span>{DEV_WORK_WORDS.draftNotRunning}</span>
        ) : null}
      </span>
    );
  return (
    <div className="relative">
      <Row
        data-draft={draft.number}
        lead={
          face ? (
            <MateFace
              shape={draft.mate.face.shape}
              size={20}
              state="idle"
              tint={draft.mate.face.tint}
            />
          ) : (
            <GitPullRequestIcon aria-hidden="true" />
          )
        }
        line={line}
        lineWraps
        size="sm"
        title={
          <InlineButton
            className="text-start after:absolute after:inset-0"
            onClick={(event) => {
              openReview(
                { kind: "change", groupId, number: draft.number },
                { from: event.currentTarget },
              );
            }}
            tone="plain"
          >
            <span className="text-muted-foreground tabular-nums">#{draft.number}</span>{" "}
            {draft.title}
          </InlineButton>
        }
        titleWraps
      />
    </div>
  );
}
