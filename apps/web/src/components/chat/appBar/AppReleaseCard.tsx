/**
 * The card the head's Release opens, over an application's own reads: the release its sheet shows
 * (`ReleaseData`), drawn as the card (`ReleaseLookContext`), while a release is offered, on its
 * way, live or stopped; and what the Merged gate says, with its one press, where there is no
 * release to show (no Production yet, nothing new, Production run or hidden elsewhere): with nothing
 * new, what Production runs and the way to every release it had, never a slide with nothing to do.
 */
import {
  mergedGateView,
  releaseCardLine,
  type MergedGateState,
} from "@t3tools/client-runtime/zerops/work/mergedGate";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, type ReactNode } from "react";

import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";
import {
  RELEASE_CARD_WORDS,
  ReleaseCardAll,
  ReleaseCardFrame,
  ReleaseLookContext,
} from "~/components/zerops/review/ReleaseCard";
import { ReleaseData } from "~/components/zerops/review/ZeropsReleaseReview";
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
import { useReleaseSheetProject, useReleaseSheetRead } from "~/zerops/useReleaseSheet";

/** The gates with no release to show: their words are the whole card. */
const SAID_ALONE: ReadonlySet<MergedGateState["g"]> = new Set([
  "nothing",
  "reading",
  "noProduction",
  "hidden",
  "outside",
  "noReleaser",
]);

/** The card reads where Production's page is and offers none of its row's asks. */
const NO_ASKER = { kind: "none" } as const;

/** What the gate says where there is no release to show, and what it leads to. */
export function ReleaseSaidCard({
  head,
  detail,
  setUp,
  onAll,
  sites,
}: {
  readonly head: string;
  readonly detail: string | null;
  /** Makes Production, where there is none yet. */
  readonly setUp?: { readonly label: string; readonly onPress: () => void } | undefined;
  /** Every release Production had; none where it had none. */
  readonly onAll?: (() => void) | undefined;
  readonly sites?: ReactNode;
}) {
  return (
    <ReleaseCardFrame
      foot={onAll === undefined ? undefined : <ReleaseCardAll onAll={onAll} />}
      line={
        detail === null ? undefined : (
          <Text render={<p />} variant="description">
            {detail}
          </Text>
        )
      }
      title={head}
    >
      {setUp === undefined && sites === undefined ? null : (
        <div className="grid gap-4 px-5 pt-4 pb-5">
          {sites}
          {setUp === undefined ? null : (
            // A press that opens its dialog, at the card's end as a dialog's own presses stand.
            <Button className="justify-self-end" onClick={setUp.onPress}>
              {setUp.label}
            </Button>
          )}
        </div>
      )}
    </ReleaseCardFrame>
  );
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
  const view = mergedGateView(gate, useNowMs(false), useHourClock());
  const { detail, flow } = useReleaseSheetRead(groupId);
  const project = useReleaseSheetProject(groupId, onClose);
  const production = useAtomValue(placeRowsAtom(groupId, NO_ASKER)).rows.find(
    ({ kind }) => kind === "production",
  )?.page;
  const line = releaseCardLine(gate);
  const look = useMemo(
    () => ({
      kind: "card" as const,
      line,
      // Production's own page lists every release it had; none where it has no page here.
      onAll:
        production === undefined
          ? undefined
          : () => {
              onClose();
              void navigate(placePageLocation(groupId, production));
            },
    }),
    [groupId, line, navigate, onClose, production],
  );
  const setUp = view?.presses.find((each) => each.press === "setUp");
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
          detail={view.detail}
          head={view.head}
          onAll={runs === null ? undefined : look.onAll}
          setUp={
            setUp === undefined
              ? undefined
              : {
                  label: setUp.label,
                  onPress: () => {
                    onClose();
                    openPutLive(groupId);
                  },
                }
          }
          sites={
            runs === null ? undefined : (
              <ReleaseSeatRead groupId={groupId} inProduction onLeave={onClose} tag={runs} />
            )
          }
        />
      </ReleaseLookContext>
    );
  if (flow === undefined)
    return (
      <ReleaseCardFrame title={RELEASE_CARD_WORDS.title.offered}>
        <div className="px-5 pt-4 pb-5">
          <Loading label={RELEASE_CARD_WORDS.reading} shape="words" />
        </div>
      </ReleaseCardFrame>
    );
  return (
    <ReleaseLookContext value={look}>
      <ReleaseData
        detail={detail}
        flow={flow}
        // A release pressed from the card that fails or lands is read in the same card.
        key={tag ?? "next"}
        onClose={onClose}
        onOpenChange={(row) => {
          if (row.change === undefined) return;
          onClose();
          openReview({ kind: "change", groupId, number: row.change.number });
        }}
        project={project}
        tag={tag}
        titleId={undefined}
      />
    </ReleaseLookContext>
  );
}
