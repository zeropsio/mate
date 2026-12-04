import { Link } from "@tanstack/react-router";
import { WORK_BATCH_WORDS } from "@t3tools/client-runtime/zerops";
import { workStep } from "@t3tools/client-runtime/zerops/work/workStep";
import { ArrowUpRightIcon, ChevronLeftIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Row } from "~/components/ui/row";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "~/components/ui/sheet";
import { Text } from "~/components/ui/text";
import { previewWindowLocation } from "~/zerops/previewWindowLocation";

import { useWorkBatch } from "./useWorkBatch";
import {
  WORK_DRAFT_MODE_LINK,
  WORK_DRAFT_MODE_TITLE,
  WorkDraftModeStep,
  useWorkDraftModes,
  type WorkDraftModes,
} from "./WorkDraftModeStep";
import {
  workBatchBar,
  workBatchRows,
  type WorkBatchItem,
  type WorkBatchOffer,
  type WorkBatchState,
} from "./workBatch.logic";

export interface OpenWorkBatch {
  readonly offer: WorkBatchOffer;
  readonly from: HTMLElement;
}

export function WorkBatchHeadPress({
  offer,
  onOpen,
}: {
  readonly offer: WorkBatchOffer | undefined;
  readonly onOpen: (batch: OpenWorkBatch) => void;
}) {
  return offer === undefined ? null : (
    <Button
      onClick={(event) => onOpen({ offer, from: event.currentTarget })}
      size="xs"
      variant="primary"
    >
      {offer.label}
    </Button>
  );
}

interface WorkBatchNavigation {
  readonly back: string;
  readonly from?: HTMLElement;
  readonly onClose: () => void;
  readonly onOpenWork?:
    | ((link: WorkBatchItem["write"]["link"], from: HTMLElement) => void)
    | undefined;
}

/** Keep the open step while the list behind it takes new Work reads. */
export function WorkBatchHost({
  back,
  children,
  onOpenWork,
}: Pick<WorkBatchNavigation, "back" | "onOpenWork"> & {
  readonly children: (open: (batch: OpenWorkBatch) => void) => ReactNode;
}) {
  const [batch, setBatch] = useState<OpenWorkBatch>();
  return (
    <>
      {children(setBatch)}
      {batch === undefined ? null : (
        <WorkBatchStep
          {...batch}
          back={back}
          onClose={() => setBatch(undefined)}
          onOpenWork={onOpenWork}
        />
      )}
    </>
  );
}

function WorkBatchStep({
  offer,
  ...navigation
}: WorkBatchNavigation & { readonly offer: WorkBatchOffer }) {
  const { state, start, stop } = useWorkBatch();
  const appId = offer.items[0]?.write.link.appId ?? "";
  const draftModes = useWorkDraftModes(appId);
  return (
    <WorkBatchStepView
      {...navigation}
      draftModes={draftModes}
      offer={offer}
      onStart={start}
      onStop={stop}
      state={state}
    />
  );
}

export function WorkBatchStepView({
  back,
  from,
  draftModes,
  offer,
  onClose,
  onOpenWork,
  onStart,
  onStop,
  state,
}: WorkBatchNavigation & {
  readonly draftModes?: WorkDraftModes;
  readonly offer: WorkBatchOffer;
  readonly onStart: (items: ReadonlyArray<WorkBatchItem>) => void;
  readonly onStop: () => void;
  readonly state: WorkBatchState;
}) {
  const [omitted, setOmitted] = useState<ReadonlySet<string>>(() => new Set());
  const [modeOpen, setModeOpen] = useState(false);
  const { action, items } = offer;
  const selected = items.filter(({ key }) => !omitted.has(key));
  const idle = state.kind === "idle";
  const bar = workBatchBar(action, state, selected.length);
  const rows = workBatchRows(idle ? items : selected, state);
  const draftModeHint = draftModes?.draftMode?.hint;
  const firstChecked =
    idle && action === "merge" && draftModeHint === true
      ? selected.find(
          ({ work }) =>
            workStep(
              work,
              { draftModeHint },
              {
                mateName: work.holderName ?? "your Mate",
                person: () => undefined,
              },
            ).hint === true,
        )
      : undefined;
  if (modeOpen && firstChecked === undefined) setModeOpen(false);
  const press =
    bar.press.action === "start"
      ? () => {
          onStart(selected);
          if (firstChecked !== undefined) draftModes?.recordMerge();
        }
      : bar.press.action === "stop"
        ? onStop
        : onClose;
  return (
    <Sheet
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
    >
      <SheetPopup
        className="max-sm:w-full"
        finalFocus={() => (from?.isConnected === true ? from : true)}
        showCloseButton={!modeOpen}
        variant="inset"
      >
        {modeOpen && firstChecked !== undefined && draftModes !== undefined ? (
          <>
            <SheetTitle className="sr-only">{WORK_DRAFT_MODE_TITLE}</SheetTitle>
            <WorkDraftModeStep
              mateName={firstChecked.work.holderName ?? "your Mate"}
              modes={draftModes}
              onBack={() => setModeOpen(false)}
              page={{ label: bar.title, close: onClose }}
            />
          </>
        ) : (
          <>
            <SheetHeader>
              <div className="self-start">
                <InlineButton onClick={onClose} tone="muted">
                  <ChevronLeftIcon aria-hidden="true" />
                  {back}
                </InlineButton>
              </div>
              <SheetTitle aria-live="polite">{bar.title}</SheetTitle>
              {bar.line === undefined ? null : <SheetDescription>{bar.line}</SheetDescription>}
            </SheetHeader>
            <SheetPanel>
              <ul aria-label="Works in this batch" className="m-0 list-none p-0">
                {rows.map(({ current, item, outcome }) => {
                  const {
                    key,
                    title,
                    write: { link },
                  } = item;
                  const failed = outcome !== undefined && outcome.kind !== "succeeded";
                  return (
                    <li key={key}>
                      <Row
                        control={
                          idle ? (
                            <InlineButton
                              render={
                                <Link
                                  {...previewWindowLocation(link.appId, undefined, undefined, {
                                    repository: link.repo,
                                    number: link.number,
                                  })}
                                  rel="noopener noreferrer"
                                  target="_blank"
                                />
                              }
                            >
                              Try it <ArrowUpRightIcon aria-hidden="true" />
                            </InlineButton>
                          ) : failed && onOpenWork !== undefined ? (
                            <InlineButton
                              onClick={(event) => {
                                onClose();
                                onOpenWork(link, from ?? event.currentTarget);
                              }}
                            >
                              Open ›
                            </InlineButton>
                          ) : undefined
                        }
                        controlStays
                        lead={
                          idle ? (
                            <Checkbox
                              aria-label={title}
                              checked={!omitted.has(key)}
                              onCheckedChange={(checked) => {
                                setOmitted((previous) => {
                                  const next = new Set(previous);
                                  if (checked) next.delete(key);
                                  else next.add(key);
                                  return next;
                                });
                              }}
                            />
                          ) : undefined
                        }
                        lineWraps
                        line={
                          failed ? (
                            <Text variant="error">{outcome.reason}</Text>
                          ) : outcome !== undefined ? (
                            WORK_BATCH_WORDS[action].completed
                          ) : current ? (
                            "sending"
                          ) : state.kind === "done" ? (
                            "not sent"
                          ) : undefined
                        }
                        size="sm"
                        title={title}
                        titleWraps
                      />
                    </li>
                  );
                })}
              </ul>
              {firstChecked === undefined ? null : (
                <Text render={<p />} variant="description">
                  <InlineButton onClick={() => setModeOpen(true)}>
                    {WORK_DRAFT_MODE_LINK}
                  </InlineButton>
                </Text>
              )}
            </SheetPanel>
            <SheetFooter>
              <Button
                disabled={!bar.press.enabled}
                onClick={press}
                size="sm"
                variant={bar.press.action === "stop" ? "secondary" : "primary"}
              >
                {bar.press.label}
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetPopup>
    </Sheet>
  );
}
