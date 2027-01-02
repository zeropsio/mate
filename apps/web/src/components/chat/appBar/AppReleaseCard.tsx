/**
 * The card the head's Release opens, over an application's own reads: the release its sheet shows
 * (`ReleaseData`), drawn as the card (`ReleaseLookContext`), while a release is offered, on its
 * way, live or stopped; and what the Merged gate says where there is no release to show (no
 * Production yet, nothing new, Production hidden or run elsewhere). Before Production, the first
 * release lists what it carries and, where it is the reader's, its press says it creates Production.
 * With nothing new, what Production runs and the way to every release it had, never a slide with
 * nothing to do. `ReleaseCardFor` is the one dispatch: the app and the design harness both draw
 * through it, so a harness state cannot pair a gate with a card the product never draws for it.
 */
import type { HourClock } from "@t3tools/shared/dateWords";
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  mergedGateView,
  releaseCardLineFor,
  sentStands,
  type MergedGateState,
  type ReleaseCardLine,
  type SentFromCard,
} from "@t3tools/client-runtime/zerops/work/mergedGate";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo, useState, type ReactNode } from "react";

import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";
import {
  RELEASE_CARD_WORDS,
  ReleaseCardReading,
  ReleaseCardAll,
  ReleaseCardBody,
  ReleaseCardFoot,
  ReleaseCardFrame,
  ReleaseCardLineText,
  ReleaseCardRows,
  ReleaseLookContext,
  ReleasersWhere,
} from "~/components/zerops/review/ReleaseCard";
import {
  ReleaseChangeRows,
  ReleaseData,
  RollbackData,
} from "~/components/zerops/review/ZeropsReleaseReview";
import type { ReviewReleaseRow } from "~/components/zerops/review/ZeropsReviewSurface";
import { ReleaseAsk } from "~/components/zerops/review/ReleaseAsk";
import { ReleaseSeatRead } from "~/components/zerops/review/ReleaseSeat";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";
import { useHourClock } from "~/hooks/useHourClock";
import { placeRowsAtom } from "~/zerops/applicationFlow";
import { useOpenPutLive } from "~/zerops/placeSheet";
import { useStandingGate } from "~/zerops/projectDoor";
import { useOpenReview, type ReviewTarget } from "~/zerops/review";
import { RELEASE_SHEET_WORDS } from "~/zerops/releaseSheet.logic";
import { useNowMs } from "~/zerops/useNowMs";
import { useReleaseAsk, type ReleaseAskPress } from "~/zerops/useReleaseAsk";
import {
  useOfferReviewRows,
  useReleaseSheetProject,
  useReleaseSheetRead,
} from "~/zerops/useReleaseSheet";

/** The gates that offer no next release: their words are the card, unless a release was picked. */
const NOTHING_NEXT: ReadonlySet<MergedGateState["g"]> = new Set([
  "nothing",
  "held",
  "reading",
  "released",
]);
/** The gates with no release to show: their words, and before Production its list, are the card. */
const SAID_ALONE: ReadonlySet<MergedGateState["g"]> = new Set([
  "noProduction",
  "hidden",
  "outside",
]);

/** The card reads where Production's page is and offers none of its row's asks. */
const NO_ASKER = { kind: "none" } as const;

/** What the first release's press, Put live, does, said beside it: it creates Production with what goes. */
export const firstReleaseSentence = (changes: number): string =>
  changes === 0
    ? "Creates Production and puts the merged code live."
    : `Creates Production and puts ${oneOrMany(changes, "this change", `these ${countWords(changes, "change")}`)} live.`;

/** The first release's list and press, before Production exists: what it carries, and its one act. */
export interface FirstReleaseOffer {
  readonly rows: ReadonlyArray<ReviewReleaseRow>;
  /** HQ's Put live verdict lets the reader make it: the list goes live, else it waits. */
  readonly can: boolean;
  readonly label: string | undefined;
  readonly onRelease: () => void;
  readonly onOpenChange: ((row: ReviewReleaseRow) => void) | undefined;
  /** The first release is someone else's: where who releases is chosen. */
  readonly onAccess: (() => void) | undefined;
}

/** What the gate says where there is no release to show, and what it leads to. */
export function ReleaseSaidCard({
  head,
  titleId,
  line,
  first,
  ask,
  onAll,
  sites,
}: {
  readonly head: string;
  readonly titleId?: string | undefined;
  readonly line: ReactNode;
  readonly first?: FirstReleaseOffer | undefined;
  /** The reader's presses about asking for it (`useReleaseAsk`). */
  readonly ask?: ReleaseAskPress | undefined;
  /** Every release Production had; none where it had none. */
  readonly onAll?: (() => void) | undefined;
  readonly sites?: ReactNode;
}) {
  const rows = first?.rows ?? [];
  const yours = rows.filter((row) => row.mine === true).length;
  const pressed = first?.label === undefined ? undefined : first;
  return (
    <ReleaseCardFrame
      foot={onAll === undefined ? undefined : <ReleaseCardAll onAll={onAll} />}
      line={line}
      title={head}
      titleId={titleId}
    >
      {rows.length === 0 &&
      pressed === undefined &&
      first?.onAccess === undefined &&
      ask === undefined &&
      (sites === undefined || sites === null) ? null : (
        <>
          <ReleaseCardBody>
            {sites}
            {rows.length === 0 ? null : (
              <ReleaseCardRows
                words={(first?.can === true
                  ? RELEASE_CARD_WORDS.goesLive
                  : RELEASE_CARD_WORDS.waits)(rows.length, yours, false)}
              >
                <ReleaseChangeRows onOpen={first?.onOpenChange} rows={rows} />
              </ReleaseCardRows>
            )}
          </ReleaseCardBody>
          <ReleaseCardFoot>
            {pressed === undefined ? null : (
              // The one press, with what it does beside it: the first release also creates Production.
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <Text className="min-w-0 flex-1" render={<p />} variant="remark">
                  {firstReleaseSentence(rows.length)}
                </Text>
                <Button className="ms-auto" onClick={pressed.onRelease}>
                  {pressed.label}
                </Button>
              </div>
            )}
            {ask === undefined ? null : <ReleaseAsk ask={ask} />}
            {first?.onAccess === undefined ? null : <ReleasersWhere onAccess={first.onAccess} />}
          </ReleaseCardFoot>
        </>
      )}
    </ReleaseCardFrame>
  );
}

/**
 * The card for one gate state: said alone where there is no release to show, else the release
 * (`release`, drawn under the card's look; `undefined` while it is read), its line from the gate.
 */
export function ReleaseCardFor({
  gate,
  nowMs,
  clock,
  tag,
  sent = false,
  onAll,
  first,
  seat,
  release,
  ask,
  titleId,
}: {
  readonly gate: MergedGateState;
  /** The reader's presses about asking for this release (`useReleaseAsk`). */
  readonly ask?: ReleaseAskPress | undefined;
  /** Its title's id, where a dialog is labelled by it. */
  readonly titleId?: string | undefined;
  readonly nowMs: number;
  readonly clock: HourClock;
  /** A release HQ made, shown instead of the next one. */
  readonly tag: string | undefined;
  /** The reader sent it from here: it is shown to its end, whatever the gate says next. */
  readonly sent?: boolean | undefined;
  readonly onAll: (() => void) | undefined;
  /** Before Production: the offer's rows and the first release's press. */
  readonly first:
    | (Omit<FirstReleaseOffer, "can" | "label" | "onAccess"> & {
        readonly onAccess: (() => void) | undefined;
      })
    | undefined;
  /** What Production runs, `runs`, where it is: its sites. */
  readonly seat: (runs: string) => ReactNode;
  readonly release: ReactNode | undefined;
}) {
  const view = mergedGateView(gate, nowMs, clock);
  const line: ReleaseCardLine | null = useMemo(
    () => releaseCardLineFor(gate, tag, { clock, nowMs }),
    [gate, tag, clock, nowMs],
  );
  // A past release's own card says no line of the gate's release, and asks nothing about it.
  const asks = line === null ? undefined : ask;
  const look = useMemo(
    () => ({ kind: "card" as const, line, onAll, ask: asks }),
    [asks, line, onAll],
  );
  // What Production runs, where the card says nothing waits or is read yet.
  const runs =
    gate.g === "nothing" || gate.g === "held" || gate.g === "reading"
      ? gate.runs
      : gate.g === "released"
        ? gate.version
        : null;
  // Nothing waits and no release of its own is asked for: what Production runs, and no slide.
  const saidAlone =
    !sent && (SAID_ALONE.has(gate.g) || (tag === undefined && NOTHING_NEXT.has(gate.g)));
  if (view !== null && saidAlone)
    return (
      <ReleaseLookContext value={look}>
        <ReleaseSaidCard
          first={
            gate.g !== "noProduction" || first === undefined
              ? undefined
              : {
                  ...first,
                  can: gate.first.kind === "yours",
                  label: view.presses.find((each) => each.press === "setUp")?.label,
                  onAccess:
                    gate.first.kind === "theirs" || gate.first.kind === "nobody"
                      ? first.onAccess
                      : undefined,
                }
          }
          ask={gate.g === "noProduction" ? ask : undefined}
          head={view.head}
          titleId={titleId}
          line={
            gate.g === "noProduction" && line !== null ? (
              <ReleaseCardLineText line={line} />
            ) : view.detail === null ? undefined : (
              <Text render={<p />} variant="description">
                {view.detail}
              </Text>
            )
          }
          onAll={runs === null ? undefined : onAll}
          sites={runs === null ? undefined : seat(runs)}
        />
      </ReleaseLookContext>
    );
  if (release === undefined)
    return (
      <ReleaseCardFrame title={RELEASE_CARD_WORDS.title.offered} titleId={titleId}>
        <ReleaseCardReading />
      </ReleaseCardFrame>
    );
  return <ReleaseLookContext value={look}>{release}</ReleaseLookContext>;
}

/**
 * Where the card leads, in every opening: its foot to Production's page with every release it had,
 * and a change it lists to that change's review: in place (`onChange`), else the card going first.
 */
function useReleaseCardWays(
  groupId: string,
  onClose: () => void,
  onChange?: ((change: { readonly key: string; readonly number: number }) => void) | undefined,
) {
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const production = useAtomValue(placeRowsAtom(groupId, NO_ASKER)).rows.find(
    ({ kind }) => kind === "production",
  )?.page;
  // Production's own page lists every release it had; none where it has no page here.
  const onAll = useMemo(
    () =>
      production === undefined
        ? undefined
        : () => {
            onClose();
            void navigate(placePageLocation(groupId, production));
          },
    [groupId, navigate, onClose, production],
  );
  const onOpenChange = useCallback(
    (row: ReviewReleaseRow) => {
      if (row.change === undefined) return;
      if (onChange !== undefined) return onChange({ key: row.key, number: row.change.number });
      onClose();
      openReview({ kind: "change", groupId, number: row.change.number });
    },
    [groupId, onChange, onClose, openReview],
  );
  return { onAll, onOpenChange };
}

/**
 * A release or a roll back opened from anywhere but the head's Release (a change, the Work page, a
 * notice): the same card, in the review's dialog where the head's popover stands.
 */
export function ReleaseCardReview({
  target,
  titleId,
  onClose,
}: {
  readonly target: Extract<ReviewTarget, { readonly kind: "release" | "rollback" }>;
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  return target.kind === "release" ? (
    <AppReleaseCard groupId={target.groupId} onClose={onClose} tag={target.tag} titleId={titleId} />
  ) : (
    <RollbackCard groupId={target.groupId} onClose={onClose} tag={target.tag} titleId={titleId} />
  );
}

/** The release asked for is older than the newest ten, and its read failed. */
function ReleaseCardFailed({
  title,
  titleId,
  onAgain,
}: {
  readonly title: string;
  readonly titleId: string | undefined;
  readonly onAgain: () => void;
}) {
  return (
    <ReleaseCardFrame title={title} titleId={titleId}>
      <ReleaseCardBody>
        <Failure
          action={
            <Button onClick={onAgain} size="sm" variant="secondary">
              Try again
            </Button>
          }
          cause="Couldn't load this release"
        />
      </ReleaseCardBody>
    </ReleaseCardFrame>
  );
}

/** A roll back to `tag`, drawn as the release's card: its slide rolls Production back. */
function RollbackCard({
  groupId,
  tag,
  titleId,
  onClose,
}: {
  readonly groupId: string;
  readonly tag: string;
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  const { detail, flow, again } = useReleaseSheetRead(groupId, tag);
  const project = useReleaseSheetProject(groupId, onClose);
  const { onAll, onOpenChange } = useReleaseCardWays(groupId, onClose);
  const look = useMemo(() => ({ kind: "card" as const, line: null, onAll }), [onAll]);
  if (again !== undefined)
    return (
      <ReleaseCardFailed
        onAgain={again}
        title={RELEASE_SHEET_WORDS.title("rollback")}
        titleId={titleId}
      />
    );
  if (flow === undefined)
    return (
      <ReleaseCardFrame title={RELEASE_SHEET_WORDS.title("rollback")} titleId={titleId}>
        <ReleaseCardReading />
      </ReleaseCardFrame>
    );
  return (
    <ReleaseLookContext value={look}>
      <RollbackData
        detail={detail}
        flow={flow}
        onClose={onClose}
        onOpenChange={onOpenChange}
        project={project}
        tag={tag}
        titleId={titleId}
      />
    </ReleaseLookContext>
  );
}

export function AppReleaseCard({
  groupId,
  tag,
  titleId,
  onClose,
  onChange,
}: {
  readonly groupId: string;
  /** A release HQ made, shown instead of the next one. */
  readonly tag: string | undefined;
  /** Its title's id, where a dialog is labelled by it. */
  readonly titleId?: string | undefined;
  readonly onClose: () => void;
  /** Reads a change it lists in place, where the card stands in a panel that can. */
  readonly onChange?:
    | ((change: { readonly key: string; readonly number: number }) => void)
    | undefined;
}) {
  const openPutLive = useOpenPutLive();
  const gate = useStandingGate(groupId);
  const nowMs = useNowMs(false);
  const clock = useHourClock();
  const { detail, flow, again } = useReleaseSheetRead(groupId, tag);
  // The release sent from here stays the card's own until HQ offers another: whoever opens the card
  // names it by its tag a moment later, and its list, its slide's room and its end stay in place.
  const [sent, setSent] = useState<SentFromCard>();
  const follows = sentStands(gate, sent, tag);
  const project = useReleaseSheetProject(groupId, onClose);
  const offerRows = useOfferReviewRows(groupId, flow);
  const { onAll, onOpenChange } = useReleaseCardWays(groupId, onClose, onChange);
  const changes = useMemo(
    () => offerRows?.flatMap(({ change }) => (change === undefined ? [] : [change.number])),
    [offerRows],
  );
  const ask = useReleaseAsk(
    groupId,
    "request" in gate ? gate.request : undefined,
    changes,
    gate.g === "noProduction" ? "putLive" : "release",
  );
  return (
    <ReleaseCardFor
      ask={ask}
      clock={clock}
      first={{
        rows: offerRows ?? [],
        onOpenChange,
        onAccess: project.onAccess,
        // The first release's own sheet: the size, the review and the confirm stay there.
        onRelease: () => {
          onClose();
          openPutLive(groupId);
        },
      }}
      gate={gate}
      nowMs={nowMs}
      onAll={onAll}
      release={
        again !== undefined ? (
          <ReleaseCardFailed
            onAgain={again}
            title={RELEASE_CARD_WORDS.title.offered}
            titleId={titleId}
          />
        ) : flow === undefined ? undefined : (
          <ReleaseData
            detail={detail}
            flow={flow}
            // A release pressed from the card that fails or lands is read in the same card.
            key={follows ? "next" : (tag ?? (sent === undefined ? "next" : `after ${sent.tag}`))}
            onClose={onClose}
            onMade={(made) =>
              setSent(
                made === undefined
                  ? undefined
                  : { tag: made, offered: gate.g === "ready" ? gate.next : undefined },
              )
            }
            onOpenChange={onOpenChange}
            project={project}
            tag={follows ? undefined : tag}
            titleId={titleId}
          />
        )
      }
      seat={(runs) => (
        <ReleaseSeatRead groupId={groupId} inProduction onLeave={onClose} tag={runs} />
      )}
      sent={follows}
      tag={follows ? sent?.tag : tag}
      titleId={titleId}
    />
  );
}
