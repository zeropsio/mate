import { createElement, useState } from "react";
import { projectNameInApp } from "@t3tools/client-runtime/zerops";
import {
  mateHasNoContainer,
  type ZeropsCandidate,
} from "@t3tools/client-runtime/zerops/candidates";
import { Failure } from "../ui/failure";
import { useMateEnable } from "./useMateEnable";
import { setUpMateEffect } from "./ZeropsProjectRow.logic";
import { ZeropsSetUpMateDialog } from "./ZeropsSetUpMateDialog";

/**
 * Whether a Mate has no computer, as its page and its card say it: HQ's `no_container`
 * (`mateRow.noContainer`), else the held listing's read (`mateHasNoContainer`), which also holds a
 * computer deleted while its Mate was already offline, which HQ keeps offline.
 */
export function mateNoComputer(
  hqNoContainer: boolean,
  candidate: ZeropsCandidate | undefined,
): boolean {
  return hqNoContainer || (candidate !== undefined && mateHasNoContainer(candidate));
}

/**
 * *Set up Mate* on a Mate with no computer (`mateRow.noContainer`), from its page or its
 * conversation: the projects screen's own Create (`useMateEnable`), confirmed first in its card's
 * words (`ZeropsSetUpMateDialog`). `press` is absent where the reader may not set it up; the
 * projects screen's card keeps its own press beside its batch of Creates.
 */
export function useMateSetUpPress(
  projectId: string | null,
  candidate: ZeropsCandidate | undefined,
) {
  const enabling = useMateEnable(projectId);
  const [confirming, setConfirming] = useState(false);
  const { enable } = enabling;
  return {
    press: enable === undefined ? undefined : () => setConfirming(true),
    busy: enabling.enabling,
    /** HQ has not said yet whether this person may set it up: offer nothing rather than another way. */
    waiting: !enabling.known,
    /** Why its Create was refused, said where the press stands. */
    failure: enabling.refusal === null ? null : createElement(Failure, { cause: enabling.refusal }),
    dialog:
      !confirming || enable === undefined || candidate === undefined
        ? null
        : createElement(ZeropsSetUpMateDialog, {
            effect: setUpMateEffect(candidate),
            name: projectNameInApp(candidate.project),
            onCancel: () => setConfirming(false),
            onConfirm: () => {
              setConfirming(false);
              enable();
            },
          }),
  };
}
