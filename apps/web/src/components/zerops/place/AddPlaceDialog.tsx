/**
 * Adding a place, Stage or Production: one centred confirm on the kit `Dialog`, the sibling of
 * `ZeropsDeleteDialog` (Karel 12-20: "otevře se ti modal ... abys to ty nějak vědomě odklikl").
 * Its title names what is added and where; one sentence says what the place is; then what the press
 * makes, as facts (`Facts`): no step list, nothing runs before the press. The one question without
 * a default (Production's *Who is it for?*) stands over the facts; every choice with a default sits
 * behind one closed *Options* fold, a muted word with its chevron as Details is. The facts stand in an
 * inset card (`Facts`' own rule), what stands in the way under them as its kit notice. The foot holds
 * Cancel and the named press, right-aligned, with one line beside them reserved for why the press
 * waits, why HQ refused it (`Failure size="line"`) or that the last try stopped. Pressed, the press
 * says its working word at the same width; the host closes the dialog when HQ takes it, and the
 * place's row says *Being created* from then on.
 */
import { ChevronDownIcon } from "lucide-react";
import { useState, type ReactNode, type Ref } from "react";

import { cn } from "~/lib/utils";

import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../ui/collapsible";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "../../ui/dialog";
import { Fact, Facts } from "../../ui/facts";
import { Failure } from "../../ui/failure";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";

/** One fact of what the press makes; `undefined` while it is read, its room held. */
export interface AddPlaceFact {
  readonly label: string;
  readonly value: ReactNode | undefined;
}

export const ADD_PLACE_WORDS = { options: "Options", cancel: "Cancel" } as const;

export function AddPlaceDialog({
  title,
  line,
  ask,
  facts,
  under,
  options,
  optionsOpen = false,
  said,
  press,
  onPress,
  onCancel,
  headingRef,
}: {
  readonly title: string;
  /** What the place is, in one sentence. */
  readonly line: string;
  /** The one question with no default, over the facts (Production's *Who is it for?*). */
  readonly ask?: ReactNode;
  /** What the press makes; none where it makes nothing (Put it live, already live elsewhere). */
  readonly facts?: ReadonlyArray<AddPlaceFact> | undefined;
  /** Under the facts: what HQ found where it refused, the project limit's line. */
  readonly under?: ReactNode;
  /** The choices with a default, behind the closed *Options* fold. */
  readonly options?: ReactNode;
  /** The fold open: as a design state shows it, or a choice inside it needs an answer. */
  readonly optionsOpen?: boolean | undefined;
  /** Why the press waits, or why HQ refused it: the line beside the press, its room always held. */
  readonly said?: { readonly words: ReactNode; readonly refused?: boolean } | undefined;
  readonly press: {
    readonly label: string;
    /** Its working word, from the press until HQ answers. */
    readonly working: string;
    readonly sending: boolean;
    readonly held: boolean;
  };
  readonly onPress: () => void;
  readonly onCancel: () => void;
  /** Its title, which takes the focus as it opens, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}) {
  const { sending } = press;
  // Closed by default; a reason given inside it (a taken name) opens it, so the press is never dead.
  const [open, setOpen] = useState(optionsOpen);
  const [asked, setAsked] = useState(optionsOpen);
  if (optionsOpen !== asked) {
    setAsked(optionsOpen);
    if (optionsOpen) setOpen(true);
  }
  return (
    <div className="flex min-h-0 flex-col" data-add-place="">
      <DialogHeader>
        <DialogTitle ref={headingRef} tabIndex={-1}>
          {title}
        </DialogTitle>
        <DialogDescription>{line}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        {/* What it is, what it makes, what stands in the way and its options, 20 px apart. */}
        <div className="grid min-w-0 gap-5">
          {ask}
          {facts === undefined || facts.length === 0 ? null : (
            <Card size="sm" variant="inset">
              <Facts>
                {facts.map((fact) => (
                  <Fact key={fact.label} label={fact.label}>
                    {fact.value ?? (
                      <span aria-hidden="true" className="inline-flex">
                        <Skeleton className="my-1.5 h-3 w-40" shape="pill" />
                      </span>
                    )}
                  </Fact>
                ))}
              </Facts>
            </Card>
          )}
          {under}
          {options === undefined ? null : (
            <Collapsible onOpenChange={setOpen} open={open}>
              <CollapsibleTrigger disabled={sending} render={<InlineButton tone="muted" />}>
                {ADD_PLACE_WORDS.options}
                <ChevronDownIcon
                  aria-hidden="true"
                  className="size-3.5 transition-transform duration-200 ease-out-strong in-data-panel-open:rotate-180 motion-reduce:transition-none"
                />
              </CollapsibleTrigger>
              <CollapsiblePanel>
                <div className="grid min-w-0 gap-6 pt-4">{options}</div>
              </CollapsiblePanel>
            </Collapsible>
          )}
        </div>
      </DialogPanel>
      <DialogFooter className="sm:flex-col sm:items-stretch sm:justify-start">
        <div className="flex flex-col gap-x-4 gap-y-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 max-sm:empty:hidden sm:min-h-5" role="status">
            {said === undefined ? null : said.refused === true ? (
              <Failure cause={said.words} size="line" />
            ) : (
              <Text render={<p />} variant="note">
                {said.words}
              </Text>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button disabled={sending} onClick={onCancel} type="button" variant="ghost">
              {ADD_PLACE_WORDS.cancel}
            </Button>
            <Button
              aria-busy={sending || undefined}
              aria-label={sending ? press.working : press.label}
              disabled={press.held || sending}
              onClick={onPress}
              type="button"
              variant="primary"
            >
              <span className="grid">
                <span
                  aria-hidden={sending}
                  className={cn("col-start-1 row-start-1", sending && "invisible")}
                >
                  {press.label}
                </span>
                <span
                  aria-hidden={!sending}
                  className={cn("col-start-1 row-start-1", !sending && "invisible")}
                >
                  {press.working}
                </span>
              </span>
            </Button>
          </div>
        </div>
      </DialogFooter>
    </div>
  );
}
