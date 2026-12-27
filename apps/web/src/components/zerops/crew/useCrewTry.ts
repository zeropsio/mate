/**
 * *Try its work* for one crewmate, as a press (`crewTry.ts` decides what it
 * does): *Try it* on a finished task's result row presses it, and the crews'
 * popover in its conversation offers *Open its site* while it opens one. An address it can open now opens
 * at once; a stopped app is run, and a copy not on dev is shown there, and the
 * address opens once the crew's feed says it can. The feed ends the wait too,
 * never a clock: a start that did not serve it, or ended on its way, settles
 * the press with why (`CrewTryWait`).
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
import {
  crewMenuFailureWord,
  crewTryEndedWords,
  crewTryOffWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand, EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useMateCommand } from "~/zerops/accountEnvironments";
import { resolveThreadRouteRef } from "~/threadRoutes";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";
import { zeropsMatesAtom } from "~/zerops/useZeropsMates";
import { crewCommands } from "~/zerops/crew/crewCommands";
import {
  crewTryPress,
  crewTryStops,
  type CrewTry,
} from "@t3tools/client-runtime/zerops/crew/crewTry";
import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { crewFailureSentence } from "~/zerops/crew/useCrewCommand";
import { useOpenCopyAddress } from "../useOpenCopyAddress";
import { noticeDoor } from "~/lib/notices";

/** A press waiting on the work. */
interface CrewTryWaiting {
  readonly handle: string;
}

/**
 * What came of the waiting press since: the Mate took it (`sent`), the feed showed no failure of
 * an earlier start (`cleared`), and its own start on its way (`begun`).
 */
interface CrewTrySeen {
  readonly sent: boolean;
  readonly cleared: boolean;
  readonly begun: boolean;
}
const NOTHING_SEEN: CrewTrySeen = { sent: false, cleared: false, begun: false };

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
  const { open: routes, down } = usePlaceAddresses(projectId);
  const inventory = useHqAppMateWork(mate?.groupId)[projectId ?? ""]?.work;
  const runCommand = useMateCommand(crewCommands.command, { reportFailure: false });
  const thread = useParams({ strict: false, select: resolveThreadRouteRef });
  const open = useOpenCopyAddress(thread?.environmentId === environmentId ? thread : null);
  const [pending, setPending] = useState(false);
  const [waiting, setWaiting] = useState<CrewTryWaiting | null>(null);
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
            { snapshot, current, routes, down },
            inventory,
          ),
    [crewmate, current, down, inventory, mateName, projectId, routes, snapshot],
  );
  const pressed =
    copy === null || row === undefined ? null : crewTryPress(copy.tries, row.working, copy.address);
  const action = pressed?.kind === "off" ? null : pressed;

  // A press waiting on the work opens it once the feed says it can — once.
  const opens = current && action?.kind === "open" ? action.address : undefined;
  const waitingHere = waiting !== null && waiting.handle === handle && opens === undefined;
  const answered = useRef<object | null>(null);
  useEffect(() => {
    if (waiting === null || waiting.handle !== handle || opens === undefined) return;
    if (answered.current === waiting) return;
    answered.current = waiting;
    setWaiting(null);
    open(opens);
  }, [handle, open, opens, waiting]);

  const name = row?.crewmate.displayName ?? handle ?? "";
  /** What went wrong with a press, said once in a toast. */
  const say = (title: string, description?: string) =>
    noticeDoor.add(
      noticeDoor.stacked({
        type: "error",
        title,
        ...(description === undefined ? {} : { description }),
      }),
    );
  // The feed ends a wait it does not open. The press clears the last start's reason, so only a
  // reason that came after that is this press's answer; a feed that was away may have missed the
  // clearing, and its whole wait on dev with it.
  const seen = useRef(NOTHING_SEEN);
  const underWay = copy?.wait.underWay ?? false;
  const failure = copy?.wait.failure ?? null;
  const onDev = copy?.tries.where === "dev";
  useEffect(() => {
    if (!waitingHere || waiting === null) return;
    if (!current) {
      const { sent, begun } = seen.current;
      if (sent) seen.current = { sent, cleared: true, begun: begun || onDev };
      return;
    }
    const { sent, cleared, begun } = seen.current;
    seen.current = { sent, cleared: cleared || failure === null, begun: begun || underWay };
    const why =
      failure !== null
        ? seen.current.cleared
          ? failure
          : null
        : seen.current.begun && !underWay
          ? crewTryEndedWords("ended", name)
          : null;
    if (why === null) return;
    setWaiting(null);
    say(crewMenuFailureWord("try", name), why);
  }, [current, failure, name, onDev, say, underWay, waiting, waitingHere]);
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
  const waitFor = (sent: boolean) => {
    seen.current = { ...NOTHING_SEEN, sent };
    setWaiting({ handle });
  };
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
          waitFor(true);
          return;
        case "run":
        case "show": {
          waitFor(false);
          void send(
            action.kind === "run" ? { _tag: "appRun", handle } : { _tag: "showOnDev", handle },
            "try",
          ).then((sent) => {
            if (sent) seen.current = { ...seen.current, sent };
            else setWaiting(null);
          });
          return;
        }
      }
    },
    stop: runs && crewTryStops(tries) ? () => void send({ _tag: "appStop", handle }, "stop") : null,
  };
}
