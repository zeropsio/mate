/**
 * *Try its work* for one crewmate, as a press (`crewTry.ts` decides what it
 * does): *Try it* on a finished task's result row presses it, and the crews'
 * popover in its conversation offers *Open its site* while it opens one. An address it can open now opens
 * at once; a stopped app is run, and a copy not on dev is shown there, and the
 * address opens once the crew's feed says it can — for as long as the engine
 * waits on a Show-on-dev request, then the wait is dropped; a start that did
 * not serve it settles the press at once with why (`crewTryFailedWords`).
 *
 * The application address rule supplies the copy and the press opens it in
 * the conversation or the Versions window. A refused command says so in a
 * toast with the engine's own sentence.
 *
 * For a crewmate the viewer may not run (D6) it only opens: work already
 * running or shown, or on its way there; running its app, showing it on dev
 * and stopping its app are not offered.
 */
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { crewCopyAddress } from "@t3tools/client-runtime/zerops";
import { crewMenuFailureWord, crewTryOffWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand, EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { stackedThreadToast, toastManager } from "~/lib/toasts";
import { useAtomCommand } from "~/state/use-atom-command";
import { resolveThreadRouteRef } from "~/threadRoutes";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";
import { zeropsMatesAtom } from "~/zerops/useZeropsMates";
import { crewCommands } from "~/zerops/crew/crewCommands";
import {
  crewTryFailedWords,
  crewTryPress,
  crewTryStops,
  type CrewTry,
} from "@t3tools/client-runtime/zerops/crew/crewTry";
import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { crewFailureSentence } from "~/zerops/crew/useCrewCommand";
import { useOpenCopyAddress } from "../useOpenCopyAddress";

/** How long a press waits for the work to open: the engine's own wait on a Show-on-dev request. */
const CREW_TRY_WAIT_MS = 10 * 60_000;

interface CrewTryControl {
  readonly tries: CrewTry;
  readonly address: AppAddress | undefined;
  /** A press does something now; not while one of its presses is on its way. */
  readonly enabled: boolean;
  /** Offered to this viewer: for a crewmate they may not run, only a press that opens. */
  readonly offered: boolean;
  /** It runs a site that answers now: a press opens it. */
  readonly opens: boolean;
  /** Why a press does nothing now, in the person's words; `null` where it does something. */
  readonly off: string | null;
  readonly press: () => void;
  /** *Stop its app*, while its own app runs and the viewer runs it; `null` otherwise. */
  readonly stop: (() => void) | null;
}

/**
 * `null` for a crewmate with no copy of the code, or a crew not read yet. `crewId`: the crew that
 * seats it, read and pressed by name.
 */
export function useCrewTry(
  environmentId: EnvironmentId | null,
  crewId: string,
  handle: string | null,
): CrewTryControl | null {
  const { snapshot, view, current } = useCrew(environmentId, crewId);
  const access = useCrewAccess(environmentId, snapshot);
  const mate = useAtomValue(zeropsMatesAtom, (directory) =>
    environmentId === null ? undefined : directory.get(environmentId),
  );
  const projectId = mate?.projectId;
  const mateName = mate?.name;
  const { open: routes } = usePlaceAddresses(projectId);
  const inventory = useHqAppMateWork(mate?.groupId)[projectId ?? ""]?.work;
  const runCommand = useAtomCommand(crewCommands.command, { reportFailure: false });
  const thread = useParams({ strict: false, select: resolveThreadRouteRef });
  const open = useOpenCopyAddress(thread?.environmentId === environmentId ? thread : null);
  const [pending, setPending] = useState(false);
  const [waiting, setWaiting] = useState<{
    readonly handle: string;
    readonly until: number;
  } | null>(null);
  const row =
    handle === null ? undefined : view?.crewmates.find((each) => each.crewmate.handle === handle);
  const crewmate = row?.crewmate;
  const copy = useMemo(
    () =>
      snapshot === null ||
      crewmate === undefined ||
      projectId === undefined ||
      mateName === undefined
        ? null
        : crewCopyAddress(
            { projectId, name: mateName },
            crewmate,
            { snapshot, current, routes },
            inventory,
          ),
    [crewmate, current, inventory, mateName, projectId, routes, snapshot],
  );
  const pressed =
    copy === null || row === undefined ? null : crewTryPress(copy.tries, row.working, copy.address);
  const action = pressed?.kind === "off" ? null : pressed;

  // A press waiting on the work opens it once the feed says it can — once:
  // the wait it answered is marked answered, and lapses with its time.
  const opens = current && action?.kind === "open" ? action.address : undefined;
  const waitingHere = waiting !== null && waiting.handle === handle && opens === undefined;
  const answered = useRef<object | null>(null);
  useEffect(() => {
    if (waiting === null || waiting.handle !== handle || opens === undefined) return;
    if (answered.current === waiting) return;
    answered.current = waiting;
    open(opens);
  }, [handle, open, opens, waiting]);
  useEffect(() => {
    if (waiting === null) return;
    const timer = setTimeout(() => setWaiting(null), Math.max(0, waiting.until - Date.now()));
    return () => clearTimeout(timer);
  }, [waiting]);

  const name = row?.crewmate.displayName ?? handle ?? "";
  /** What went wrong with a press, said once in a toast. */
  const say = (title: string, description?: string) =>
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title,
        ...(description === undefined ? {} : { description }),
      }),
    );
  // A start that failed, its own app's or its copy's on dev, answers the wait in its own words. The
  // press clears the last start's reason, so only a reason that came after the press clearing it is
  // this press's answer.
  const failure =
    copy === null || crewmate === undefined ? null : crewTryFailedWords(copy.tries, crewmate);
  const cleared = useRef<object | null>(null);
  useEffect(() => {
    if (!waitingHere || waiting === null) return;
    if (failure === null) {
      cleared.current = waiting;
      return;
    }
    if (cleared.current !== waiting) return;
    setWaiting(null);
    say(failure);
  }, [failure, say, waiting, waitingHere]);
  const send = useCallback(
    async (command: CrewCommand, press: "try" | "stop"): Promise<boolean> => {
      if (environmentId === null) return false;
      setPending(true);
      const result = await runCommand({
        environmentId,
        input: { ...command, crewId },
      });
      setPending(false);
      if (result._tag === "Success") return true;
      if (!isAtomCommandInterrupted(result)) {
        say(
          crewMenuFailureWord(press, name),
          crewFailureSentence(squashAtomCommandFailure(result)),
        );
      }
      return false;
    },
    [crewId, environmentId, name, runCommand, say],
  );

  if (copy === null || handle === null) return null;
  const { address, tries } = copy;
  const waitFor = () => setWaiting({ handle, until: Date.now() + CREW_TRY_WAIT_MS });
  const runs = access.crewmate(handle) === null;
  const onlyOpens = action?.kind === "open" || action?.kind === "wait";
  return {
    tries,
    address,
    enabled: action !== null && current && !pending && !waitingHere && !access.reading,
    offered: runs || onlyOpens,
    opens: action?.kind === "open",
    off:
      pressed?.kind === "off"
        ? crewTryOffWords(pressed.why, row?.crewmate.displayName ?? handle)
        : null,
    press: () => {
      if (action === null || !(runs || onlyOpens)) return;
      switch (action.kind) {
        case "open":
          open(action.address);
          return;
        case "wait":
          waitFor();
          return;
        case "run":
        case "show":
          waitFor();
          void send(
            action.kind === "run" ? { _tag: "appRun", handle } : { _tag: "showOnDev", handle },
            "try",
          ).then((sent) => {
            if (!sent) setWaiting(null);
          });
          return;
      }
    },
    stop: runs && crewTryStops(tries) ? () => void send({ _tag: "appStop", handle }, "stop") : null,
  };
}
