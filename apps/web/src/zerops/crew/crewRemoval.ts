/**
 * A removal's presses. The Mate refuses one whose question left out what a leaving copy holds and
 * names it; the person is asked with those names, and the press goes again with what they let go.
 *
 * @module zerops/crew/crewRemoval
 */
import {
  crewCopiesLetGo,
  crewCopiesNamed,
  crewCopyShown,
  crewDropsLetGo,
  type CrewDroppedWork,
} from "@t3tools/client-runtime/zerops/crew/crews";
import {
  crewRemoveHeldConfirm,
  crewRemoveUnlandedConfirm,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCopyHolds, CrewSnapshot } from "@t3tools/contracts";

import { askConfirm, type ConfirmAsk } from "../../confirmDialog";
import type { UseCrewCommand } from "./useCrewCommand";

type Crewmate = CrewSnapshot["crewmates"][number];
type Commands = Pick<UseCrewCommand, "send" | "lastFailure" | "clearError">;

interface Leaving {
  readonly commands: Commands;
  /** The row or button the press came from. */
  readonly origin: string;
  /** What the crews' questions already named, the unread copies among it. */
  readonly drops: ReadonlyArray<CrewDroppedWork>;
  readonly mateName: string;
  readonly nameOf: (handle: string) => string;
}

const askDrop = ({ commands }: Leaving, question: Pick<ConfirmAsk, "title" | "description">) => {
  // The question says what the refusal did.
  commands.clearError();
  return askConfirm({ ...question, confirm: "Drop and remove", tone: "destructive" });
};

/** What only the copies hold, as the Mate read it, named before it goes with `leaves`. */
const askHeld = (leaving: Leaving, held: ReadonlyArray<CrewCopyHolds>, leaves: string) =>
  askDrop(
    leaving,
    crewRemoveHeldConfirm(
      held.map(({ handle, ...copy }) => ({ ...copy, name: leaving.nameOf(handle) })),
      leaves,
      leaving.mateName,
    ),
  );

/** Whether the crew went; `"kept"` where the person took the removal back, `"failed"` shows. */
export async function removeCrewAsking(
  leaving: Leaving,
  crewmates: CrewSnapshot["crewmates"],
): Promise<"removed" | "kept" | "failed"> {
  const { commands, origin } = leaving;
  // The question named the work that goes with it: its press drops that, and nobody else's.
  let drops = crewDropsLetGo(leaving.drops);
  while (
    (await commands.send(
      {
        _tag: "removeCrew",
        ...(drops.length === 0 ? {} : { discardUnlanded: true, drops: [...drops] }),
      },
      origin,
    )) === null
  ) {
    const held = commands.lastFailure()?.copies;
    if (held === undefined || crewCopiesNamed(drops, held)) return "failed";
    const letGo = crewCopiesLetGo(drops, held, crewmates);
    // A builder this page doesn't know yet can't be let go here: the refusal says to reload.
    if (!crewCopiesNamed(letGo, held)) return "failed";
    if (!(await askHeld(leaving, held, "this crew"))) return "kept";
    drops = letGo;
  }
  return "removed";
}

/** Whether the crewmate `handle` went. `dropsWork`: a confirm already named its work not finished. */
export async function removeCrewmateAsking(
  leaving: Leaving,
  handle: string,
  crewmate: Crewmate | undefined,
  dropsWork: boolean,
): Promise<boolean> {
  const { commands, origin, mateName } = leaving;
  const name = leaving.nameOf(handle);
  const unread = leaving.drops.some((drop) => drop.copy.handle === handle && drop.unread === true);
  // The confirm that named its work dropping it already decided its unlanded copy: one press. A
  // copy nobody can read is no part of that work: it is asked about.
  let discardUnlanded = dropsWork && !unread;
  let copy = discardUnlanded && crewmate !== undefined ? crewCopyShown(crewmate) : undefined;
  while (
    (await commands.send(
      {
        _tag: "removeCrewmate",
        handle,
        discardUnlanded,
        ...(copy === undefined ? {} : { copy }),
      },
      origin,
    )) === null
  ) {
    const failure = commands.lastFailure();
    if (failure?.reason !== "unlanded-commits" || crewmate === undefined) return false;
    // A Mate from before it read a copy's files names none: what the crew's rows say is asked.
    const held =
      failure.copies ??
      (unread && copy === undefined
        ? [{ handle, files: null, ...((crewmate.lane?.ahead ?? 0) > 0 ? { unlanded: true } : {}) }]
        : undefined);
    if (held !== undefined) {
      if (copy !== undefined && crewCopiesNamed([copy], held)) return false;
      if (!(await askHeld(leaving, held, name))) return false;
      copy = crewCopiesLetGo(copy === undefined ? [] : [copy], held, [crewmate])[0];
    } else {
      // Its unlanded work was let go already, and it is refused all the same.
      if (copy !== undefined && copy.filesOnly !== true) return false;
      if (!(await askDrop(leaving, { title: crewRemoveUnlandedConfirm(name, mateName) })))
        return false;
      const { filesOnly: _filesOnly, ...whole } = copy ?? crewCopyShown(crewmate);
      copy = whole;
    }
    discardUnlanded = true;
  }
  return true;
}
