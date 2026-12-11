/**
 * A production deployed outside Mate, on the project's page: the row that says so in the place of
 * the Going live card (`ProductionOutside`), and the short form that says it, changes its address or
 * takes it back (`OutsideProductionDialog`), opened from the slot of Production's first row
 * (`OutsideProductionForm`: *Change*, or *Already live elsewhere* where Put it live is not offered)
 * or from the Put it live sheet. An Owner or Admin presses; anyone else reads the row.
 *
 * It is what somebody said, never something Mate saw: no word here says a deploy ran.
 */
import { Failure } from "~/components/ui/failure";
import { OUTSIDE_MATE_MEANS, PRODUCTION_OUTSIDE_MATE } from "@t3tools/client-runtime/zerops";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { ArrowUpRightIcon, GlobeIcon } from "lucide-react";
import { useEffectEvent, useId, useLayoutEffect, useState, type ReactNode } from "react";

import type { AppOutsideProduction } from "~/zerops/useAppOutsideProduction";

import { Button, InlineButton } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import { SectionAction } from "../system";
import { outsideAddressOf, outsideSaveChanges } from "./outsideProduction.logic";
import { cn } from "~/lib/utils";
import { HERO, HERO_ICON, HERO_TEXT, HERO_TITLE, HERO_WHY } from "./pageLayout";
import { Text } from "~/components/ui/text";

/** The press as the page hands it: who may, how it stands, and the one write. */
export type OutsideControl = Pick<AppOutsideProduction, "editable" | "press" | "save" | "reset">;

/** What the form's first line calls it, on a project not said to be deployed outside Mate yet. */
export const ALREADY_LIVE_ELSEWHERE = "Already live elsewhere";

/**
 * The form's opener in the slot of Production's first row (`children`: its verb, *Change* or
 * *Already live elsewhere*), so the card around it is the same card whoever reads it.
 */
export function OutsideProductionForm({
  name,
  current,
  control,
  children,
}: {
  /** The project's name. */
  readonly name: string;
  /** How it stands: `null` where nobody said production is deployed outside Mate. */
  readonly current: { readonly address: string | null } | null;
  readonly control: OutsideControl;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span data-zerops-outside-production-open="">
        <SectionAction onClick={() => setOpen(true)}>{children}</SectionAction>
      </span>
      <OutsideProductionDialog
        control={control}
        current={current}
        name={name}
        onClose={() => setOpen(false)}
        open={open}
      />
    </>
  );
}

/**
 * The form, a dialog: one sentence on what it means, an optional Address, Save; where it stands
 * already, *No longer true*. It stays open while HQ is asked
 * and until the page under it says what HQ took; HQ's refusal is said in it.
 */
export function OutsideProductionDialog({
  name,
  current,
  control,
  open,
  onClose,
}: {
  /** The project's name. */
  readonly name: string;
  /** How it stands: `null` where nobody said production is deployed outside Mate. */
  readonly current: { readonly address: string | null } | null;
  readonly control: OutsideControl;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [shown, setShown] = useState(false);
  // Each opening starts from what stands and forgets the last refusal (`control.reset`), whoever
  // opened it: the control's record of a refusal is the project's, kept across its forms.
  if (open !== shown) {
    setShown(open);
    if (open) setTyped(current?.address ?? "");
  }
  const forget = useEffectEvent(() => control.reset());
  useLayoutEffect(() => {
    if (open) forget();
  }, [open]);
  const id = useId();
  const { press, save } = control;
  const saving = press.kind === "saving";
  const address = outsideAddressOf(typed);
  const close = onClose;
  return (
    <>
      <Dialog
        onOpenChange={(next) => {
          // Asked of HQ, it stays until HQ answered: its answer is said here.
          if (!saving && !next) onClose();
        }}
        open={open}
      >
        <DialogPopup className="max-w-lg">
          <form
            className="contents"
            data-zerops-surface="project-outside-production-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (address.kind !== "ok" || save === undefined) return;
              save({ address: address.address }, close);
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {current === null ? ALREADY_LIVE_ELSEWHERE : PRODUCTION_OUTSIDE_MATE}
              </DialogTitle>
              <DialogDescription>
                Use this when something outside Mate deploys {name}'s production. Mate then offers
                no release for it.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <div className="grid gap-1.5">
                <Label htmlFor={id}>
                  Address
                  <span className="font-normal text-muted-foreground">optional</span>
                </Label>
                <Input
                  aria-invalid={address.kind === "invalid" ? true : undefined}
                  autoComplete="off"
                  disabled={saving}
                  id={id}
                  inputMode="url"
                  nativeInput
                  onChange={(event) => {
                    setTyped(event.target.value);
                  }}
                  placeholder="https://"
                  spellCheck={false}
                  value={typed}
                />
                {/* One line's room, held: what is said here never moves the buttons under it. */}
                <Text className="min-h-5" render={<p />} variant="description">
                  {press.kind === "refused" ? (
                    <Failure cause={press.words} role="alert" size="line" />
                  ) : address.kind === "invalid" ? (
                    address.why
                  ) : (
                    "Where people open it. Leave it empty if there is none to give."
                  )}
                </Text>
              </div>
            </DialogPanel>
            <DialogFooter>
              {current === null ? null : (
                <span className="flex sm:me-auto">
                  <Button
                    disabled={saving || save === undefined}
                    onClick={() => {
                      save?.(null, close);
                    }}
                    size="sm"
                    variant="destructive-ghost"
                  >
                    {saving && press.lifting ? "Removing…" : "No longer true"}
                  </Button>
                </span>
              )}
              <Button disabled={saving} onClick={close} size="sm" variant="ghost">
                Cancel
              </Button>
              <Button
                disabled={saving || save === undefined || !outsideSaveChanges(current, address)}
                size="sm"
                type="submit"
                variant="primary"
              >
                {saving && !press.lifting ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </>
  );
}

/**
 * Production's row where it is deployed outside Mate, in the Going live card's place and frame: what that
 * means in one line, and its address where one was given. Nothing on it is pressed: *Change* is
 * its section's.
 */
export function ProductionOutside({
  address,
  line,
}: {
  readonly address: AppAddress | undefined;
  readonly line: ReadonlyArray<string>;
}) {
  return (
    <div className={HERO} data-zerops-outside-production="">
      {/* Production outside Mate says a fact: its mark is quiet, nothing on it acts. */}
      <span aria-hidden="true" className={cn(HERO_ICON, "bg-foreground/7 text-muted-foreground")}>
        <GlobeIcon className="size-5" />
      </span>
      <div className={HERO_TEXT}>
        <p className={HERO_TITLE}>{line.join(" · ")}</p>
        <p className={HERO_WHY}>
          {OUTSIDE_MATE_MEANS}
          {address === undefined ? null : (
            <>
              {" "}
              <InlineButton
                aria-label={`Open production at ${address.host}`}
                className="max-w-full align-bottom"
                data-zerops-place-address=""
                render={<a href={address.url} rel="noreferrer" target="_blank" />}
                tone="plain"
              >
                <span className="truncate">{address.host}</span>
                <ArrowUpRightIcon aria-hidden="true" />
              </InlineButton>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
