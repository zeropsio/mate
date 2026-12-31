/**
 * *Put live* once it was pressed, in the confirm's own frame (`AddPlaceDialog`), so the window it
 * was pressed in only changes what it holds: its title, the answer on the line under it, then its
 * steps (`ProcessLine`), the press and Close in the foot. Stopped, the step that stopped says why
 * and the press is *Put live again*; live, its address leads, to open or to copy, and how it got
 * there folds under it. What went out is the one row every act has.
 */
import type {
  ProcessPress,
  ProcessReader,
  PutLiveProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { oneOrMany } from "@t3tools/shared/listWords";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";

import type { SetupReread } from "~/zerops/addStage.logic";
import { PUT_LIVE_WORDS, type PlaceFoot } from "~/zerops/addPlace.logic";
import type { PutLiveSheetView, PutLiveShapeChoice } from "~/zerops/putLive.logic";
import type { OperationPresses } from "~/zerops/useOperationPresses";

import { PlacePageLink } from "../settingsNext/SettingsSubPage";
import { Alert, AlertAction, AlertTitle } from "../ui/alert";
import { InlineButton } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Dot } from "../ui/dot";
import { Row } from "../ui/row";
import { HqProblems } from "./review/HqProblems";
import { AddPlaceDialog } from "./place/AddPlaceDialog";
import { topUpPress } from "./place/PutLiveConfirm";
import { WhatRow, WhatRows } from "./place/WhatRow";
import type { ProjectLimitHeld } from "./ZeropsCreditForecast";
import { ProcessLine, StepPress } from "./process/ProcessLine";
import { ReleaseChangeRows } from "./review/ZeropsReleaseReview";
import type { ReviewReleaseRow } from "./review/ZeropsReviewSurface";

export function PutLiveSheet({
  project,
  view,
  process,
  reader,
  chosen,
  changes,
  foot,
  findings,
  onChange,
  onPress,
  stepPresses = NO_PRESSES,
  onStepPress,
  onClose,
  headingRef,
  waiting,
  limit,
  reread,
  sending = false,
  place,
}: {
  readonly project: string;
  readonly view: PutLiveSheetView;
  /** Its steps from the press to live (`processSteps`' `put-live`). */
  readonly process: PutLiveProcess;
  readonly reader: ProcessReader;
  /** Who it is for, as it was pressed; `undefined` where that is not known here. */
  readonly chosen: PutLiveShapeChoice | undefined;
  /** What goes out with its first release; `undefined` while HQ's offer is read. */
  readonly changes: ReadonlyArray<ReviewReleaseRow> | undefined;
  /** Under the steps: what a stop left, or its End. */
  readonly foot?: ReactNode;
  /** What HQ's review of the first release found, where it stops the release before set-up. */
  readonly findings?: Parameters<typeof HqProblems>[0]["problems"];
  /** Back to the question, its answer kept; none where it may not be answered again. */
  readonly onChange?: (() => void) | undefined;
  /** The press on the reader's step (`view.press`). */
  readonly onPress: () => void;
  /** Its release's failed step's way out (`failedDeployWayOut`), where it offers the reader one. */
  readonly stepPresses?: ReadonlyArray<ProcessPress> | undefined;
  readonly onStepPress?: ((press: ProcessPress) => void) | undefined;
  readonly onClose: () => void;
  /** Its title, which takes the focus as the sheet opens, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  /**
   * The Continue and End of a run that waits for the reader (`useOperationPresses`): the
   * Continue's working word and hold, and what HQ said of either, at the press.
   */
  readonly waiting?: OperationPresses | undefined;
  /** Zerops' project limit, after a stop: again would stop there again, so the press is the way out. */
  readonly limit?: ProjectLimitHeld | undefined;
  /** Reads the setup files again, where they could not be read (`setupReread`). */
  readonly reread?: SetupReread | undefined;
  /** Pressed again, and HQ has not answered yet. */
  readonly sending?: boolean;
  /** Production as its page is addressed: where a domain of the person's own is set. */
  readonly place?: { readonly groupId: string; readonly environmentId: string } | undefined;
}) {
  // Live by HQ, its release still on its way, is under way to the reader; one whose release
  // stopped did not go live.
  const stopped =
    view.at === "failed" ||
    (view.at === "live" && process.steps.some(({ state }) => state === "failed"));
  // It is live to the reader once they can open it: its address is the last step.
  const live = view.wentOut && process.opening !== true;
  const going = !stopped && (view.at === "running" || (view.at === "live" && !live));
  const site = live ? process.site : undefined;
  // Live, and nobody outside reaches it: a worker, or an app whose address is off.
  const unreached = live && !stopped && site === undefined && place !== undefined;
  const { press } = view;
  // The reader's Continue, on its way: its working word, held; what came of it, at the press.
  const continuing = press?.act === "continue" ? waiting?.continue : undefined;
  // One press in the foot: the reader's step's own, else the failed step's first way out.
  const [first, ...others] = press === undefined ? stepPresses : [undefined, ...stepPresses];
  const label = press?.label ?? first?.label;
  const answer = chosen === undefined ? [] : [chosen.title, chosen.monthly ?? []].flat();
  const limited = view.at === "failed" && limit !== undefined;
  const steps = (
    <ProcessLine
      process={process}
      reader={reader}
      writing={press?.held === true}
      yours={
        others.length === 0 ? null : (
          <>
            {others.flatMap((each) =>
              each === undefined
                ? []
                : [<StepPress key={each.act} onPress={onStepPress} press={each} />],
            )}
          </>
        )
      }
    />
  );
  const out =
    changes === undefined || changes.length === 0 ? null : (
      <WhatRow
        meta={`${String(changes.length)} ${oneOrMany(changes.length, "change", "changes")}`}
        title={live ? PUT_LIVE_WORDS.wentOut : PUT_LIVE_WORDS.goesOut}
      >
        <div className="px-3 pt-1 pb-3">
          <ReleaseChangeRows rows={changes} />
        </div>
      </WhatRow>
    );
  return (
    <AddPlaceDialog
      foot={footOf({ going, hold: view.hold, reread, waiting })}
      headingRef={headingRef}
      leave="close"
      line={
        <>
          {site !== undefined
            ? PUT_LIVE_WORDS.liveLine
            : answer.length > 0
              ? answer.join(" \u00b7 ")
              : PUT_LIVE_WORDS.line}
          {onChange === undefined || !stopped ? null : (
            <>
              {" \u00b7 "}
              <InlineButton onClick={onChange}>Change</InlineButton>
            </>
          )}
        </>
      }
      makes={
        site === undefined ? (
          <>
            {steps}
            {foot}
            {out === null && !unreached ? null : (
              <WhatRows>
                {out}
                {unreached ? (
                  <AddressesRow onGo={onClose} place={place} title="Add an address" />
                ) : null}
              </WhatRows>
            )}
          </>
        ) : (
          <>
            <LiveAddress site={site} />
            {place === undefined ? null : (
              <WhatRows>
                <AddressesRow onGo={onClose} place={place} title="Use your own domain" />
              </WhatRows>
            )}
          </>
        )
      }
      notice={
        findings !== undefined && findings.length > 0 ? (
          <HqProblems asked={press?.act === "ask-to-fix"} problems={findings} />
        ) : limited ? (
          limit.notice
        ) : undefined
      }
      onCancel={onClose}
      onPress={() => {
        if (press !== undefined) onPress();
        else if (first !== undefined) onStepPress?.(first);
      }}
      press={
        limited
          ? topUpPress(limit)
          : site !== undefined
            ? { label: "Open", working: "Open", sending: false, held: false, href: site.url }
            : label === undefined
              ? undefined
              : {
                  label: continuing?.word ?? label,
                  working: press?.act === "put-live" ? PUT_LIVE_WORDS.working : label,
                  sending,
                  held:
                    press?.held === true || continuing?.held === true || first?.disabled === true,
                }
      }
      title={
        going
          ? PUT_LIVE_WORDS.going(project)
          : live
            ? PUT_LIVE_WORDS.live(project)
            : stopped
              ? PUT_LIVE_WORDS.stopped(project)
              : press?.act === "continue" || press?.act === "review"
                ? PUT_LIVE_WORDS.waits(project)
                : // Whose turn it is, of which project: nothing else in the window names it.
                  `${project} ${view.title.charAt(0).toLowerCase()}${view.title.slice(1)}`
      }
    />
  );
}

const NO_PRESSES: ReadonlyArray<ProcessPress> = [];

/** The foot's line: what HQ said of the reader's press, why it waits, or that it may be closed. */
function footOf({
  going,
  hold,
  reread,
  waiting,
}: {
  readonly going: boolean;
  readonly hold: string | undefined;
  readonly reread: SetupReread | undefined;
  readonly waiting: OperationPresses | undefined;
}): PlaceFoot {
  if (waiting?.failure != null) return { kind: "refused", words: waiting.failure };
  const words = waiting?.line ?? hold ?? (going ? PUT_LIVE_WORDS.carriesOn : undefined);
  return words === undefined
    ? { kind: "none" }
    : { kind: "reason", words, again: words === hold ? reread : undefined };
}

/** The way to where production's domains and addresses are set: the sheet makes way for its page. */
function AddressesRow({
  onGo,
  place,
  title,
}: {
  readonly onGo: () => void;
  readonly place: { readonly groupId: string; readonly environmentId: string };
  readonly title: string;
}) {
  return (
    <Row
      control={<ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />}
      controlStays
      pressable
      render={
        <PlacePageLink
          groupId={place.groupId}
          onClick={onGo}
          place={place.environmentId}
          sub="addresses"
        />
      }
      size="sm"
      title={title}
    />
  );
}

/** What a first release ends on: its address, live, to open or to copy. */
function LiveAddress({ site }: { readonly site: { readonly host: string; readonly url: string } }) {
  return (
    <Alert icon={<Dot tone="success" />} surface="tint" variant="success">
      <AlertTitle>
        <InlineButton
          className="wrap-anywhere whitespace-normal"
          render={<a href={site.url} rel="noopener noreferrer" target="_blank" />}
          tone="plain"
        >
          {site.host}
        </InlineButton>
      </AlertTitle>
      <AlertAction>
        <CopyButton label="the address" value={site.host} />
      </AlertAction>
    </Alert>
  );
}
