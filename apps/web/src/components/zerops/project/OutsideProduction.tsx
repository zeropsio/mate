/**
 * A production deployed outside Mate, on the project's page: the short form that says so, changes
 * its address or takes it back (`OutsideProductionForm`), a dialog opened from production's card:
 * *Already live elsewhere* before anybody said so, *Change Production* after. An Owner or Admin
 * presses; anyone else reads the card.
 *
 * It is what somebody said, never something Mate saw: no word here says a deploy ran.
 */
import { Failure } from "~/components/ui/failure";
import { PRODUCTION_OUTSIDE_MATE } from "@t3tools/client-runtime/zerops";
import { useId, useState, type ReactNode } from "react";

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

/** What the form's first line calls it, on a project not said to be deployed outside Mate yet. */
export const ALREADY_LIVE_ELSEWHERE = "Already live elsewhere";

/**
 * The form, a dialog its own button opens (`children`: production's *Change Production*, or
 * *Already live elsewhere* before anybody said so): one sentence on what
 * it means, an optional Address, Save; where it stands already, *No longer true*. It stays
 * open while HQ is asked and until the page under it says what HQ took; HQ's refusal is said in it.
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
  const [typed, setTyped] = useState("");
  const id = useId();
  const { press, save } = control;
  const saving = press.kind === "saving";
  const address = outsideAddressOf(typed);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <span data-zerops-outside-production-open="">
        <Button
          onClick={() => {
            setTyped(current?.address ?? "");
            control.reset();
            setOpen(true);
          }}
          size="sm"
          variant="secondary"
        >
          {children}
        </Button>
      </span>
      <Dialog
        onOpenChange={(next) => {
          // Asked of HQ, it stays until HQ answered: its answer is said here.
          if (!saving) setOpen(next);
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
