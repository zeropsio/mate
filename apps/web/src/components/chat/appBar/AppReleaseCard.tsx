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
  releaseCardLine,
  type MergedGateState,
  type ReleaseCardLine,
} from "@t3tools/client-runtime/zerops/work/mergedGate";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo, type ReactNode } from "react";

import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";
import {
  RELEASE_CARD_WORDS,
  ReleaseCardAll,
  ReleaseCardFrame,
  ReleaseCardLineText,
  ReleaseCardRows,
  ReleaseLookContext,
} from "~/components/zerops/review/ReleaseCard";
import {
  ReleaseAskPress,
  ReleaseChangeRows,
  ReleaseData,
} from "~/components/zerops/review/ZeropsReleaseReview";
import type { ReviewReleaseRow } from "~/components/zerops/review/ZeropsReviewSurface";
import { ReleaseSeatRead } from "~/components/zerops/review/ReleaseSeat";
import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { useHourClock } from "~/hooks/useHourClock";
import { placeRowsAtom } from "~/zerops/applicationFlow";
import { useOpenPutLive } from "~/zerops/placeSheet";
import { useMergedGate } from "~/zerops/projectDoor";
import { useOpenReview } from "~/zerops/review";
import { useNowMs } from "~/zerops/useNowMs";
import {
  useOfferReviewRows,
  useReleaseSheetProject,
  useReleaseSheetRead,
  type ReleaseAsking,
} from "~/zerops/useReleaseSheet";

/** The gates with no release to show: their words, and before Production its list, are the card. */
const SAID_ALONE: ReadonlySet<MergedGateState["g"]> = new Set([
  "nothing",
  "reading",
  "noProduction",
  "hidden",
  "outside",
]);

/** The card reads where Production's page is and offers none of its row's asks. */
const NO_ASKER = { kind: "none" } as const;

/** What the first release's press does, said beside it: it creates Production, then releases. */
export const firstReleaseSentence = (changes: number): string =>
  changes === 0
    ? "Creates Production, then releases what main holds."
    : `Creates Production, then releases ${oneOrMany(changes, "this change", `these ${countWords(changes, "change")}`)}.`;

/** The first release's list and press, before Production exists: what it carries, and its one act. */
export interface FirstReleaseOffer {
  readonly rows: ReadonlyArray<ReviewReleaseRow>;
  /** HQ's Put it live verdict lets the reader make it: the list goes live, else it waits. */
  readonly can: boolean;
  readonly label: string | undefined;
  readonly onRelease: () => void;
  readonly onOpenChange: ((row: ReviewReleaseRow) => void) | undefined;
  /** The first release is someone else's whom the reader may ask: the ask's press. */
  readonly ask: ReleaseAsking | undefined;
  /** The one person HQ names who can release it, when it names one: the ask is to them. */
  readonly askTo?: string | undefined;
}

/** What the gate says where there is no release to show, and what it leads to. */
export function ReleaseSaidCard({
  head,
  line,
  first,
  onAll,
  sites,
}: {
  readonly head: string;
  readonly line: ReactNode;
  readonly first?: FirstReleaseOffer | undefined;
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
    >
      {rows.length === 0 &&
      pressed === undefined &&
      first?.ask === undefined &&
      (sites === undefined || sites === null) ? null : (
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pt-4 pb-5">
          {sites}
          {rows.length === 0 ? null : (
            <ReleaseCardRows
              words={(first?.can === true ? RELEASE_CARD_WORDS.goesLive : RELEASE_CARD_WORDS.waits)(
                rows.length,
                yours,
                false,
              )}
            >
              <ReleaseChangeRows onOpen={first?.onOpenChange} rows={rows} />
            </ReleaseCardRows>
          )}
          {first?.ask === undefined ? null : (
            <ReleaseAskPress asking={first.ask} to={first.askTo} />
          )}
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
        </div>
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
  onAll,
  first,
  seat,
  release,
}: {
  readonly gate: MergedGateState;
  readonly nowMs: number;
  readonly clock: HourClock;
  /** A release HQ made, shown instead of the next one. */
  readonly tag: string | undefined;
  readonly onAll: (() => void) | undefined;
  /** Before Production: the offer's rows and the first release's press. */
  readonly first:
    | (Omit<FirstReleaseOffer, "can" | "label" | "ask"> & { readonly ask: ReleaseAsking })
    | undefined;
  /** What Production runs, `runs`, where it is: its sites. */
  readonly seat: (runs: string) => ReactNode;
  readonly release: ReactNode | undefined;
}) {
  const view = mergedGateView(gate, nowMs, clock);
  const line: ReleaseCardLine | null = useMemo(() => releaseCardLine(gate, clock), [gate, clock]);
  const look = useMemo(() => ({ kind: "card" as const, line, onAll }), [line, onAll]);
  // What Production runs, where the card says nothing waits or is read yet.
  const runs =
    gate.g === "nothing" || gate.g === "reading"
      ? gate.runs
      : gate.g === "released"
        ? gate.version
        : null;
  // Nothing waits and no release of its own is asked for: what Production runs, and no slide.
  const saidAlone = SAID_ALONE.has(gate.g) || (gate.g === "released" && tag === undefined);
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
                  ask: gate.first.kind === "ask" ? first.ask : undefined,
                  askTo:
                    gate.first.kind === "ask" && gate.first.releasers?.length === 1
                      ? gate.first.releasers[0]?.name
                      : undefined,
                }
          }
          head={view.head}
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
      <ReleaseCardFrame title={RELEASE_CARD_WORDS.title.offered}>
        <div className="px-5 pt-4 pb-5">
          <Loading label={RELEASE_CARD_WORDS.reading} shape="words" />
        </div>
      </ReleaseCardFrame>
    );
  return <ReleaseLookContext value={look}>{release}</ReleaseLookContext>;
}

export function AppReleaseCard({
  groupId,
  tag,
  onClose,
}: {
  readonly groupId: string;
  /** A release HQ made, shown instead of the next one. */
  readonly tag: string | undefined;
  readonly onClose: () => void;
}) {
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const openPutLive = useOpenPutLive();
  const gate = useMergedGate(groupId);
  const nowMs = useNowMs(false);
  const clock = useHourClock();
  const { detail, flow } = useReleaseSheetRead(groupId);
  const project = useReleaseSheetProject(groupId, onClose);
  const offerRows = useOfferReviewRows(groupId);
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
      onClose();
      openReview({ kind: "change", groupId, number: row.change.number });
    },
    [groupId, onClose, openReview],
  );
  return (
    <ReleaseCardFor
      clock={clock}
      first={{
        rows: offerRows ?? [],
        onOpenChange,
        ask: project.ask,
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
        flow === undefined ? undefined : (
          <ReleaseData
            detail={detail}
            flow={flow}
            // A release pressed from the card that fails or lands is read in the same card.
            key={tag ?? "next"}
            onClose={onClose}
            onOpenChange={onOpenChange}
            project={project}
            tag={tag}
            titleId={undefined}
          />
        )
      }
      seat={(runs) => (
        <ReleaseSeatRead groupId={groupId} inProduction onLeave={onClose} tag={runs} />
      )}
      tag={tag}
    />
  );
}
