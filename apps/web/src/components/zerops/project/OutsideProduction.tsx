/**
 * A production said to be deployed outside Mate, on the project's page: the short form that changes
 * its address or takes it back (`OutsideProductionDialog`), opened by *Change* in the slot of
 * Production's row (`OutsideProductionForm`). Saying it the first time is the Put it live sheet's
 * other answer (`PutLiveElsewhere`). An Owner or Admin presses; anyone else reads the row.
 *
 * It is what somebody said, never something Mate saw: no word here says a deploy ran.
 */
import { Failure } from "~/components/ui/failure";
import { PRODUCTION_OUTSIDE_MATE } from "@t3tools/client-runtime/zerops";
import { useEffectEvent, useId, useLayoutEffect, useState } from "react";

import type { AppOutsideProduction } from "~/zerops/useAppOutsideProduction";

import { Button } from "../../ui/button";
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
import { outsideAddressOf, outsideSaveChanges } from "./outsideProduction.logic";
import { Text } from "~/components/ui/text";

/** The press as the page hands it: who may, how it stands, and the one write. */
export type OutsideControl = Pick<AppOutsideProduction, "editable" | "press" | "save" | "reset">;

/** The form's opener, *Change*, in the slot of Production's row. */
export function OutsideProductionForm({
  name,
  current,
  control,
}: {
  /** The project's name. */
  readonly name: string;
  /** Where it is said to run, where an address was given. */
  readonly current: { readonly address: string | null };
  readonly control: OutsideControl;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        data-zerops-outside-production-open=""
        onClick={() => setOpen(true)}
        size="sm"
        variant="secondary"
      >
        Change
      </Button>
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
 * The form, a dialog: one sentence on what it means, an optional Address, Save, and *No longer
 * true*. It stays open while HQ is asked and until the page under it says what HQ took; HQ's
 * refusal is said in it.
 */
function OutsideProductionDialog({
  name,
  current,
  control,
  open,
  onClose,
}: {
  /** The project's name. */
  readonly name: string;
  readonly current: { readonly address: string | null };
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
    if (open) setTyped(current.address ?? "");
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
              <DialogTitle>{PRODUCTION_OUTSIDE_MATE}</DialogTitle>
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
