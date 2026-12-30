/**
 * Which computers are this Mate's: for each a `<id>.json`, which says how it last said it is, for while
 * it is away, beside the `<id>.sock` its link is served on.
 *
 * @module computer/record
 */
import {
  ZeropsComputer,
  type ZeropsComputerConnect,
  type ZeropsComputerRun,
  type ZeropsComputerSystem,
} from "@t3tools/contracts";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";
import { idWhereNamedAlike, SHORT_ID } from "@t3tools/shared/computerNames";
import { askToAllow, listedName } from "@t3tools/shared/macAccess";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { doorWords, UPDATE_WORDS } from "./wire.ts";

export const ComputerRecord = Schema.Struct({
  id: Schema.String,
  computer: ZeropsComputer,
  /**
   * Whose computer it is, by Zerops user id: the Mate's owner when it was connected, `null` when HQ
   * named none; that one is no later owner's either. Absent on one connected before the record said it,
   * or before HQ first told this Mate its owner; connecting it again names it.
   */
  person: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** The public half of the key it enters the project with; absent on one that comes over a VPN. */
  key: Schema.optionalKey(Schema.String),
  /** The one it could enter with instead, once its person presses Switch: it does not come by it yet. */
  offers: Schema.optionalKey(Schema.String),
  /** Its connector is from before the door and somebody may have come in: not used until it has updated. */
  tooOld: Schema.optionalKey(Schema.Literal(true)),
});
export type ComputerRecord = typeof ComputerRecord.Type;

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(ComputerRecord));
export const decodeComputerRecord = (json: string): ComputerRecord | undefined =>
  Option.getOrUndefined(decode(json));

/** What the Mate keeps of its computers; `unreadable` when that is not all of them. */
export interface KeptComputers {
  readonly computers: ReadonlyArray<ComputerRecord>;
  readonly unreadable: boolean;
}

/** One kept computer's file: nothing where there is none, `"unreadable"` where it says nothing. */
export type KeptComputer = ComputerRecord | "unreadable" | undefined;

/** All of them, by name, from each one's file. */
export const keptComputers = (files: ReadonlyArray<KeptComputer>): KeptComputers => ({
  computers: files
    .filter((file): file is ComputerRecord => file !== undefined && file !== "unreadable")
    .sort((a, b) => a.computer.name.localeCompare(b.computer.name) || a.id.localeCompare(b.id)),
  unreadable: files.includes("unreadable"),
});

export const computerPaths = (baseDir: string) => {
  const dir = `${baseDir}/computers`;
  return {
    dir,
    stateDir: `${baseDir}/userdata`,
    record: (id: string) => `${dir}/${id}.json`,
    socket: (id: string) => `${dir}/${id}.sock`,
    /** Which directory of the Mate has which name on that computer. */
    copies: (id: string) => `${dir}/copies/${id}`,
    /** There once its connection was ended here: a missing record alone never sends a computer away. */
    ended: (id: string) => `${dir}/${id}.ended`,
    /** What the person decided about each computer's key: let in, or taken back (`entry.ts`). */
    keys: `${dir}/keys`,
    /** There once HQ or one of the computers said that the door is in force (`ZeropsComputerDoors`). */
    inForce: `${dir}/door-in-force`,
    addresses: `${baseDir}/computer-addresses.json`,
  };
};
export type ComputerPaths = ReturnType<typeof computerPaths>;

/** The one line that connects a computer to this Mate, for each system. */
export const connectLines = (project: string, hostname: string): ZeropsComputerConnect => {
  const words = hostname === "zcp" ? [project] : [project, hostname];
  // A project's id may start with a dash, which `sh` would take for an option.
  const unix = `curl -fsSL ${DEFAULT_HOSTED_APP_URL}/computer.sh | sh -s -- ${words.join(" ")}`;
  return {
    mac: unix,
    linux: unix,
    // The plain form: Windows Defender takes a download made into a script block by hand for malware.
    windows: `$MateLine = '${project}'${hostname === "zcp" ? "" : `, '${hostname}'`}; irm ${DEFAULT_HOSTED_APP_URL}/computer.ps1 | iex`,
  };
};

/**
 * What `computer status --json` prints, and zcp's guidance reads: the shape is the seam between them
 * (zeropsio/zcp:docs/spec-mate.md §2.10).
 */
export interface ComputerStatusReport {
  readonly connect: ZeropsComputerConnect;
  readonly computers: ReadonlyArray<
    ZeropsComputer & {
      readonly id: string;
      readonly here: boolean;
      /** `ComputerRecord.tooOld`. */
      readonly tooOld?: true;
      /** With `blocked`: what to ask the person for, which zcp repeats. */
      readonly allow?: string;
    }
  >;
}

/** One computer as `computer status` reports it. */
export const reported = (
  { id, computer, tooOld }: Pick<ComputerRecord, "id" | "computer" | "tooOld">,
  here: boolean,
): ComputerStatusReport["computers"][number] => ({
  ...computer,
  id,
  here,
  ...(tooOld ? { tooOld } : {}),
  ...(computer.apps === "blocked"
    ? { allow: askToAllow(listedName(computer.listedAs), computer.missing) }
    : {}),
});

const SYSTEM_NAMES: Readonly<Record<ZeropsComputerSystem, string>> = {
  mac: "macOS",
  windows: "Windows",
  linux: "Linux",
};

/** Nothing of the sort is connected: worth telling the person how, not another try. */
export const NONE_EXIT = 69;

const NONE_TEXT =
  "No computer is connected to this Mate. The person connects theirs in Your computers, in the side panel: they choose there what you may do on it, only exchange files or also use its programs, and paste the line it shows on that computer.";

/** macOS writes a curved apostrophe into its name ("Ada’s Mac"), and an agent repeats a straight one. */
const spelt = (name: string) => name.normalize("NFC").replaceAll(/[‘’]/gu, "'").toLowerCase();
const named = (name: string) => (record: ComputerRecord) =>
  spelt(record.computer.name) === spelt(name);
/** How a command names one of them: by its name, or by the start of its id where another has that name. */
const nameOf = ({ id, computer: { name } }: ComputerRecord, kept: ReadonlyArray<ComputerRecord>) =>
  idWhereNamedAlike(
    { id, name },
    kept.map((one) => ({ id: one.id, name: one.computer.name })),
  ) ?? `"${name}"`;
const listed = (kept: ReadonlyArray<ComputerRecord>): string =>
  kept
    .map(
      (record) =>
        `--on ${nameOf(record, kept)} for ${record.computer.name} (${SYSTEM_NAMES[record.computer.system]})`,
    )
    .join(", ");

/** Those a command that names none may mean: a computer that is nobody's takes no work, so it leaves the others clear. */
export const reachable = (kept: ReadonlyArray<ComputerRecord>): ReadonlyArray<ComputerRecord> => {
  const known = kept.filter(({ person }) => person?.trim());
  return known.length > 0 ? known : kept;
};

/** Which computer a command is for, or why that cannot be told; never a guess between two. */
export const chooseComputer = (
  kept: ReadonlyArray<ComputerRecord>,
  on: string | undefined,
): ComputerRecord | { readonly refused: string; readonly exitCode: number } => {
  if (kept.length === 0) return { refused: NONE_TEXT, exitCode: NONE_EXIT };
  const byName = on === undefined ? reachable(kept) : kept.filter(named(on));
  const meant =
    on === undefined || byName.length > 0
      ? byName
      : kept.filter(({ id }) => on.length >= SHORT_ID && id.startsWith(on));
  const [one, another] = meant;
  if (one !== undefined && another === undefined) return one;
  const why =
    one === undefined
      ? `No computer of this Mate's is named ${on}`
      : on === undefined
        ? `This Mate has ${kept.length} computers`
        : `${meant.length} computers are named ${on}`;
  return {
    refused: `${why}. Say which, right after the command's first word: ${listed(kept)}.`,
    exitCode: 64,
  };
};

/** One computer in words, as `computer status` tells it; `on` is what a command takes for it where its name is not enough. */
export const describeComputer = (
  computer: Omit<ComputerStatusReport["computers"][number], "id">,
  on?: string,
): string => {
  const by = on === undefined ? "" : `, --on ${on}`;
  const who = `${computer.name} (${SYSTEM_NAMES[computer.system]} ${computer.version}${by})`;
  if (!computer.here) {
    return `${who} is not here now. It comes back by itself when it wakes and has a network, also after a restart. If it does not, the person pastes the line for it from Your computers, in the side panel, on that computer again.`;
  }
  if (computer.stopped !== undefined) {
    return `${who} is connected, but the person stopped you there. Do not try again: they let you go on in Your computers, in the side panel.`;
  }
  if (computer.loan?.over !== undefined) {
    return `${who} is connected, but the person lent it to you for a time and that is over. Do not try again: they lend it again at that computer, where Your computers, in the side panel, shows how. What you still run there goes on, and its result waits for you until then.`;
  }
  if (computer.tooOld) return `${who} is connected. ${UPDATE_WORDS}`;
  if (computer.door?.inForce && computer.door.state !== "open")
    return `${who} is connected. ${doorWords(computer.door.state)}`;
  if (computer.level === "files") {
    const ending = computer.levelEnding ? " What ran there before still ends." : "";
    return `${who} is connected, and the person lets you only exchange files with it: computer copy, computer get and computer list work, nothing can run or open there.${ending} If the work needs more, ask them: Your computers, in the side panel, shows how they allow it at that computer.`;
  }
  const programs = computer.level === "programs";
  const apps = {
    none: "",
    off: programs
      ? " Seeing and using apps is not allowed there; the person allows it at that computer, and Your computers shows how."
      : " Seeing and using apps is not allowed there; the person turns it on in Your computers.",
    asking: computer.settingUp
      ? " The person allowed apps there; it still gets ready for them, which takes a minute."
      : " The person is being asked, on that computer, to allow apps.",
    blocked: ` macOS has not let the Mate use apps there yet. Ask the person to ${computer.allow}`,
    on: " Apps can be seen and used.",
  }[computer.apps];
  if (programs) {
    return `${who} is connected, and the person lets you use its programs, files and accounts. What runs there runs as them, in their own home: do only what they asked for, leave their other files as they are, and ask before anything that sends, buys, publishes or deletes in their name.${apps}`;
  }
  return `${who} is connected. What runs there works in the Mate's folder, which is no lock on the person's other files: leave those alone.${apps}`;
};

export const renderComputerRun = ({ id, label, startedAt }: ZeropsComputerRun, now: number) => {
  const elapsed = now - startedAt;
  const duration = elapsed < 0 ? "duration unknown" : `${Math.round(elapsed / 1000)} s`;
  return `${id}  ${label}  ${duration}`;
};

/** `computer status` for an agent or a person reading text; the exit code says whether one is here. */
export const renderComputerStatus = ({
  computers,
}: ComputerStatusReport): { readonly text: string; readonly exitCode: number } =>
  computers.length === 0
    ? { exitCode: NONE_EXIT, text: NONE_TEXT }
    : {
        exitCode: computers.some(({ here }) => here) ? 0 : 1,
        text: [
          ...computers.map((computer) =>
            describeComputer(computer, idWhereNamedAlike(computer, computers)),
          ),
          ...(computers.length > 1
            ? [
                "With several, every command says which it is for, right after its first word: --on and its name.",
              ]
            : []),
        ].join("\n"),
      };
