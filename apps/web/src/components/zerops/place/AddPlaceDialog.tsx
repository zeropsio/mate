/**
 * Adding a place, Stage or Production: one centred confirm on the kit `Dialog`, the sibling of
 * `ZeropsDeleteDialog` (Karel 12-20: "otevře se ti modal ... abys to ty nějak vědomě odklikl").
 * Both confirms fill the same slots in the same order (Fable 12-20, add-place-dialog-redesign):
 * its title and one line of what the place is; then in the panel the way (Production only), the
 * one thing the person answers, what the press makes as bare facts at the reading size, a notice
 * only where the way on is elsewhere, and *More options* folded (Stage only). The panel has no card,
 * tint or skeleton: the foot's ground is its one grey. The foot holds one line of why the press
 * waits, HQ's refusal (`Failure size="line"`) or that the last try stopped, beside Cancel and the
 * named press; pressed, the press says its working word at the same width. The host closes the
 * dialog once HQ took the press: the place's row says *Being created* from then on.
 */
import { ArrowUpRightIcon } from "lucide-react";
import { useState, type ReactNode, type Ref } from "react";

import type { SetupReread } from "~/zerops/addStage.logic";
import type { PlaceFoot } from "~/zerops/addPlace.logic";
import { PLACE_STOPPED_WORDS } from "~/zerops/addPlace.logic";
import { cn } from "~/lib/utils";

import { Button, InlineButton } from "../../ui/button";
import { InlineFold } from "../../ui/opens";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../ui/collapsible";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "../../ui/dialog";
import { Failure } from "../../ui/failure";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";

const LEAVE = { cancel: "Cancel", close: "Close", back: "Back" } as const;

export const ADD_PLACE_WORDS = { more: "More options", cancel: "Cancel", close: "Close" } as const;

export function AddPlaceDialog({
  title,
  line,
  way,
  ask,
  makes,
  notice,
  more,
  elsewhere,
  foot,
  press,
  onPress,
  onCancel,
  onDetails,
  headingRef,
  leave = "cancel",
}: {
  readonly title: string;
  /** What the place is, in one line; under way, the answer it was started with. */
  readonly line: ReactNode;
  /** How it comes about, where it has more than one way (Production). */
  readonly way?: ReactNode;
  /** The one thing the person answers: a Stage's name, who Production is for, a way's field. */
  readonly ask?: ReactNode;
  /** What the press makes, as facts; none where it makes nothing. */
  readonly makes?: ReactNode;
  /** Above the foot, where the way on is elsewhere: the foot's line is empty then. */
  readonly notice?: ReactNode;
  /** The choices with a default, folded; `said` names those changed from it on the trigger. */
  readonly more?:
    | {
        readonly said: string | undefined;
        /** Opened by its owner: a design state, or a choice inside needs an answer. */
        readonly open: boolean;
        readonly children: ReactNode;
      }
    | undefined;
  /** The way to a place this press does not make, said last in the panel. */
  readonly elsewhere?: ReactNode;
  readonly foot: PlaceFoot;
  /** The named press; none where nothing can be pressed here: the foot is a single Close. */
  readonly press:
    | {
        readonly label: string;
        /** Its working word, from the press until HQ answers. */
        readonly working: string;
        readonly sending: boolean;
        readonly held: boolean;
        /** Held by a read on its way: what is read, said to a screen reader; the press turns. */
        readonly reading?: string | undefined;
        /** Where it leads outside Mate: the press is a link to it. */
        readonly href?: string | undefined;
      }
    | undefined;
  readonly onPress: () => void;
  readonly onCancel: () => void;
  /** A stopped try's steps (`foot.kind === "stopped"`). */
  readonly onDetails?: (() => void) | undefined;
  /** Its title, which takes the focus as it opens, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  /**
   * What the other press does: before the press *Cancel*; under way *Close*, which stops nothing;
   * on a way beside the first, *Back* to it.
   */
  readonly leave?: keyof typeof LEAVE;
}) {
  const sending = press?.sending === true;
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-add-place="">
      <DialogHeader>
        <DialogTitle ref={headingRef} tabIndex={-1}>
          {title}
        </DialogTitle>
        <DialogDescription>{line}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 transition-opacity duration-200 ease-out-strong starting:opacity-0 motion-reduce:transition-none">
          {notice}
          {way}
          {ask}
          {makes}
          {more === undefined ? null : (
            <More disabled={sending} open={more.open} said={more.said}>
              {more.children}
            </More>
          )}
          {elsewhere}
        </div>
      </DialogPanel>
      <DialogFooter className="mt-auto sm:flex-col sm:items-stretch sm:justify-start">
        <div className="flex flex-col gap-x-4 gap-y-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 max-sm:empty:hidden sm:min-h-5" role="status">
            <Foot foot={foot} onDetails={onDetails} />
          </div>
          <div className="flex gap-2 sm:justify-end">
            {press === undefined ? (
              <Button className="max-sm:flex-1" onClick={onCancel} type="button" variant="outline">
                {ADD_PLACE_WORDS.close}
              </Button>
            ) : press.href !== undefined ? (
              <>
                <Button onClick={onCancel} type="button" variant="ghost">
                  {LEAVE[leave]}
                </Button>
                <Button
                  className="max-sm:flex-1"
                  render={<a href={press.href} rel="noreferrer" target="_blank" />}
                  variant="primary"
                >
                  {press.label}
                  <ArrowUpRightIcon aria-hidden="true" />
                </Button>
              </>
            ) : (
              <>
                <Button disabled={sending} onClick={onCancel} type="button" variant="ghost">
                  {LEAVE[leave]}
                </Button>
                <Button
                  aria-busy={sending || press.reading !== undefined || undefined}
                  aria-label={sending ? press.working : (press.reading ?? press.label)}
                  className="max-sm:flex-1"
                  disabled={press.held || sending}
                  onClick={onPress}
                  type="button"
                  variant="primary"
                >
                  <span className="grid">
                    <span
                      aria-hidden={sending}
                      className={cn(
                        "col-start-1 row-start-1 flex items-center justify-center gap-1.5",
                        sending && "invisible",
                      )}
                    >
                      {press.reading === undefined ? null : (
                        <Spinner aria-hidden="true" role="presentation" size="sm" />
                      )}
                      {press.label}
                    </span>
                    <span
                      aria-hidden={!sending}
                      className={cn(
                        "col-start-1 row-start-1 flex items-center justify-center gap-1.5",
                        !sending && "invisible",
                      )}
                    >
                      <Spinner aria-hidden="true" role="presentation" size="sm" />
                      {press.working}
                    </span>
                  </span>
                </Button>
              </>
            )}
          </div>
        </div>
      </DialogFooter>
    </div>
  );
}

/** After the words that the setup files could not be read: reads them again. */
export function SetupRereadPress({ again }: { readonly again: SetupReread | undefined }) {
  return again === undefined ? null : (
    <>
      {" "}
      <InlineButton disabled={again.busy} onClick={again.press}>
        Try again
      </InlineButton>
    </>
  );
}

/** The foot's line: why the press waits, HQ's refusal, or the stopped try with its steps. */
function Foot({
  foot,
  onDetails,
}: {
  readonly foot: PlaceFoot;
  readonly onDetails: (() => void) | undefined;
}) {
  switch (foot.kind) {
    case "none":
      return null;
    case "refused":
      return <Failure cause={foot.words} size="line" />;
    case "reason":
      return (
        <Text render={<p />} variant="remark">
          {foot.words}
          <SetupRereadPress again={foot.again} />
        </Text>
      );
    case "stopped":
      return (
        <Text render={<p />} variant="remark">
          {PLACE_STOPPED_WORDS.line}{" "}
          {onDetails === undefined ? null : (
            <InlineButton onClick={onDetails}>{PLACE_STOPPED_WORDS.details}</InlineButton>
          )}
        </Text>
      );
  }
}

/**
 * *More options*, closed by default, a muted word with its chevron as Details is; what differs from
 * the defaults follows on its line. Its owner opens it where a choice inside needs an answer.
 */
function More({
  said,
  open: opened,
  disabled,
  children,
}: {
  readonly said: string | undefined;
  readonly open: boolean;
  readonly disabled: boolean;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(opened);
  const [asked, setAsked] = useState(opened);
  if (opened !== asked) {
    setAsked(opened);
    if (opened) setOpen(true);
  }
  return (
    <Collapsible onOpenChange={setOpen} open={open}>
      <CollapsibleTrigger
        className="max-w-full justify-self-start"
        disabled={disabled}
        render={<InlineFold />}
      >
        <span className="min-w-0 truncate">
          {said === undefined ? ADD_PLACE_WORDS.more : `${ADD_PLACE_WORDS.more} · ${said}`}
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 pt-5">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
