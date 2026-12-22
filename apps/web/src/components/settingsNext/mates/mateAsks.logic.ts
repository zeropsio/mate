import type { MateAsks } from "@t3tools/client-runtime/zerops/hq";

/** One choice of who may ask a Mate, as its page offers it. */
export interface MateAsksChoice {
  readonly value: MateAsks;
  readonly label: string;
  /** What it lets happen, from the Mate's own project. */
  readonly effect: string;
}

export interface MateAsksWords {
  readonly title: string;
  readonly line: string;
  readonly choices: ReadonlyArray<MateAsksChoice>;
  /** Said under the choices where the reader cannot change them; none for its owner. */
  readonly note: string | null;
}

/**
 * "Who can ask <Mate>" (Karel 12-21 22:13): its owner picks People with access, so a colleague's Mate
 * may ask it, straight away where everyone who uses that Mate can open its project and after one
 * Send otherwise; or Only my Mates. Read by others, it says who changes it. `project`: its own
 * project's name; none says "<Mate>'s project", never "its", which reads as the asking Mate's.
 */
export function mateAsksWords(
  name: string,
  project: string | undefined,
  mine: boolean,
): MateAsksWords {
  const where = project === undefined || project.trim() === "" ? `${name}'s project` : project;
  return {
    title: `Who can ask ${name}`,
    line: `Another Mate's ask reaches ${name} straight away when everyone who uses that Mate can open ${where}. Otherwise it waits for a Send.`,
    choices: [
      {
        value: "people",
        label: "People with access",
        effect: mine
          ? `Your Mates and your colleagues' Mates, when everyone who uses them can open ${where}.`
          : `Its owner's Mates and colleagues' Mates, when everyone who uses them can open ${where}.`,
      },
      {
        value: "owner",
        label: mine ? "Only my Mates" : "Only its owner's Mates",
        effect: mine
          ? `Only your own Mates. Your colleagues' Mates can't ask ${name}.`
          : `Only its owner's own Mates. Colleagues' Mates can't ask ${name}.`,
      },
    ],
    note: mine ? null : `Only ${name}'s owner changes this.`,
  };
}
