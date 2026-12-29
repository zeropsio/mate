import type { ReactNode } from "react";

import { actThenClose, type ConfirmTone } from "~/confirmDialog";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";
import { Failure } from "./ui/failure";

/**
 * The app's one confirmation (census class 11), for a component that holds whether it is open:
 * the question as the title, what going ahead does, Cancel, and the button named for the act in
 * its tone. Going ahead acts, then closes it. `askConfirm` (`~/confirmDialog`) draws this same dialog
 * from code.
 */
export function ConfirmDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  readonly title: ReactNode;
  readonly description?: ReactNode | undefined;
  readonly confirm: ReactNode;
  /** The button that goes no further: "Cancel" unless named for what not going ahead means ("Not now"). */
  readonly cancel?: ReactNode | undefined;
  readonly tone: ConfirmTone;
  readonly onConfirm: () => void;
  /** Going ahead is not possible now. */
  readonly disabled?: boolean | undefined;
  /**
   * Going ahead is asked of someone who may say no: the dialog stays, says `waiting` on its button
   * and lets nobody away while `pending`, then `refused` above the buttons. Its holder closes it
   * once the answer is yes.
   */
  readonly answer?:
    | {
        readonly pending: boolean;
        readonly waiting: string;
        readonly refused: string | undefined;
      }
    | undefined;
  /** A second way on, quieter than the first, to the left: "Use token by token". */
  readonly aside?: { readonly label: ReactNode; readonly onPress: () => void } | undefined;
  /** Drawn above the composer's drawer, which it is asked from. */
  readonly overDrawer?: boolean | undefined;
}) {
  const { answer } = props;
  const pending = answer?.pending === true;
  const press = (act: () => void) => () => actThenClose(act, () => props.onOpenChange(false));
  return (
    <AlertDialog
      open={props.open}
      onOpenChange={(open) => {
        if (!pending) props.onOpenChange(open);
      }}
      {...(props.onOpenChangeComplete === undefined
        ? {}
        : { onOpenChangeComplete: props.onOpenChangeComplete })}
    >
      <AlertDialogPopup
        showCloseButton={!pending}
        {...(props.overDrawer ? { "data-composer-drawer-layer": "true" } : {})}
      >
        {/* A question taller than the screen scrolls here, so its buttons stay in reach. */}
        <AlertDialogHeader className="min-h-0 overflow-y-auto">
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          {props.description === undefined ? null : (
            <AlertDialogDescription className="max-h-60 overflow-y-auto whitespace-pre-line wrap-anywhere">
              {props.description}
            </AlertDialogDescription>
          )}
          {answer?.refused === undefined ? null : (
            <Failure cause={answer.refused} role="alert" size="line" />
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          {props.aside === undefined ? null : (
            <Button variant="ghost" className="sm:mr-auto" onClick={press(props.aside.onPress)}>
              {props.aside.label}
            </Button>
          )}
          <AlertDialogClose disabled={pending} render={<Button variant="secondary" />}>
            {props.cancel ?? "Cancel"}
          </AlertDialogClose>
          <Button
            aria-busy={pending || undefined}
            disabled={props.disabled === true || pending}
            onClick={answer === undefined ? press(props.onConfirm) : props.onConfirm}
            type="button"
            variant={props.tone}
          >
            {pending ? answer?.waiting : props.confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
