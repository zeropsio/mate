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
  /** A second way on, quieter than the first, to the left: "Use token by token". */
  readonly aside?: { readonly label: ReactNode; readonly onPress: () => void } | undefined;
  /** Drawn above the composer's drawer, which it is asked from. */
  readonly overDrawer?: boolean | undefined;
}) {
  const press = (act: () => void) => () => actThenClose(act, () => props.onOpenChange(false));
  return (
    <AlertDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      {...(props.onOpenChangeComplete === undefined
        ? {}
        : { onOpenChangeComplete: props.onOpenChangeComplete })}
    >
      <AlertDialogPopup {...(props.overDrawer ? { "data-composer-drawer-layer": "true" } : {})}>
        {/* A question taller than the screen scrolls here, so its buttons stay in reach. */}
        <AlertDialogHeader className="min-h-0 overflow-y-auto">
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          {props.description === undefined ? null : (
            <AlertDialogDescription className="max-h-60 overflow-y-auto whitespace-pre-line wrap-anywhere">
              {props.description}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          {props.aside === undefined ? null : (
            <Button variant="ghost" className="sm:mr-auto" onClick={press(props.aside.onPress)}>
              {props.aside.label}
            </Button>
          )}
          <AlertDialogClose render={<Button variant="secondary" />}>
            {props.cancel ?? "Cancel"}
          </AlertDialogClose>
          <Button
            disabled={props.disabled}
            onClick={press(props.onConfirm)}
            type="button"
            variant={props.tone}
          >
            {props.confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
