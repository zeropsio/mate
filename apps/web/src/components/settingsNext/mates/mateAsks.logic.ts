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
  /** Said beside the title where the reader cannot change them; none for its owner. */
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
    line: `An ask reaches ${name} straight away where everyone who uses the asking Mate can open ${where}, else after one Send.`,
    choices: [
      {
        value: "people",
        label: "People with access",
        effect: mine ? "Your Mates and your colleagues'." : "Its owner's Mates and colleagues'.",
      },
      {
        value: "owner",
        label: mine ? "Only my Mates" : "Only its owner's Mates",
        effect: mine ? "Your colleagues' Mates can't ask." : "Colleagues' Mates can't ask.",
      },
    ],
    note: mine ? null : `Only ${name}'s owner changes this.`,
  };
}
