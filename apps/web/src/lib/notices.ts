import { anchoredToastManager, stackedThreadToast, toastManager } from "./toasts";

/**
 * The notice door (design-system §9, Failures and notices): every notice the app raises goes
 * through here, and the toast managers and the stacked builder are private to it and to the kit
 * that draws them (lint t3code/notice-door). A press's own failure is not a notice: it shows in
 * place, under its press (`Failure`, `failureWords`); a notice is an event with no place on
 * screen, such as Undo or a finished background task; a standing fact (a newer version) stands in
 * its place instead.
 */
export const noticeDoor = {
  /** Shows a notice in the app's stack; returns its id for `update` and `close`. */
  add: (...args: Parameters<typeof toastManager.add>) => toastManager.add(...args),
  /** Shows a notice anchored to the element it is about. */
  addAnchored: (...args: Parameters<typeof anchoredToastManager.add>) =>
    anchoredToastManager.add(...args),
  update: (...args: Parameters<typeof toastManager.update>) => toastManager.update(...args),
  close: (...args: Parameters<typeof toastManager.close>) => toastManager.close(...args),
  /** A notice's stacked body: its words above, its action on a row of its own. */
  stacked: stackedThreadToast,
};
