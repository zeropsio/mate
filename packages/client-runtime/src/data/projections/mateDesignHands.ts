/**
 * Who may be drawing a design now, one hand per writer: a conversation of its Mate, the Mate's own
 * or a crewmate's, or a subagent either started. A hand stands on the screen its writer last
 * touched: a file of the design its call changed, a command or a patch that names one, or a look at
 * a screen's address. Under its folder, or under the same `design/<name>` in another copy of the
 * code (a crewmate's or a lease's). A hand stands only on the design it works in (`handIsIn`); one
 * there whose calls named no screen yet (a shell write the call does not show) has no screen: the
 * canvas gives it the screen whose file changed while it ran. A hand leaves when its turn (or
 * subagent) ends. Read from what the account
 * already holds (the Mate's conversation rows, the items of runs it follows, HQ's crew digest),
 * never asked of the Mate: a conversation the account does not follow shows no hand.
 */
import type { Item } from "@t3tools/contracts";
import { MATE_TINT_IDS } from "@t3tools/shared/brand";

import {
  callWords,
  designFoldersNamed,
  designWriters,
  handNameIn,
  runsAtWork,
} from "../../zerops/designHands.ts";
import type { ReadPlace } from "../../zerops/designReadPlace.ts";
import { recordedMateFace } from "../../zerops/mateTints.ts";
import { extractChangedFiles } from "../../work-log/activityNormalization.ts";
import { engineFactId, engineRowsKey } from "../families/mateEngine.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { operationResult } from "../model.ts";
import { sentWordsKey } from "../operations/receipts.ts";
import { sameValue } from "./equal.ts";
import { hqMateIdentities } from "./hqMateIdentity.ts";
import { hqMateOverview } from "./hqMates.ts";
import { mateFeed } from "./mateFeeds.ts";
import { mateDesignId } from "../families/mateDesign.ts";

/** Someone working on a screen now, in the shape the canvas draws (`DesignHand`). */
export interface MateDesignHand {
  /** One per open call and file. */
  readonly id: string;
  readonly name: string;
  /** The tint its face wears, as `MateFace` takes it. */
  readonly face: string;
  /**
   * The file under the design's folder it last touched: `home.html`, `parts/button.html`; null
   * while nothing it did named one.
   */
  readonly screen: string | null;
  /** Its last touch was a look at the screen (its address), not a write. */
  readonly looking: boolean;
  /**
   * Where on its screen its last call reads (`ReadPlace`), or where its write lands while it runs;
   * absent after a write or none.
   */
  readonly reading?: ReadPlace;
  /** What a subagent was started for, in its words ("Home · V2"): it may name its screen. */
  readonly words: string | null;
  /** The Mate itself, a subagent it or a crewmate started, or a crewmate. */
  readonly by: "mate" | "subagent" | "crewmate";
  /** Whose subagent it is: the Mate's or the crewmate's name; null for no subagent. */
  readonly of: string | null;
  /** That Mate's or crewmate's own face: a subagent's plate wears it, as its hand it is. */
  readonly ofFace?: string | undefined;
  /** It writes the design in another copy of the code: what it writes shows once it is brought back. */
  readonly copy: boolean;
  /** A call of it that writes the design runs now; else it rests where it last worked. */
  readonly writing: boolean;
  /**
   * Its last touch of the design was a write of its screen: when that call ended, null while it
   * runs. Absent: its last touch was a read, a look or none.
   */
  readonly wroteAt?: number | null;
  /**
   * The kind of the call it runs now, anywhere (`read`, `command`, `edit`): what its plate says it
   * does. Absent while none runs.
   */
  readonly step?: string;
  /**
   * The turn's own writer waits for the subagents it started: while one is at work, or its run
   * waits on them after its turn. They are at work, not it.
   */
  readonly waiting: boolean;
  /** The conversation whose turn it is: stopping that turn stops it, and its subagents with it. */
  readonly conversation: string;
  /**
   * The files of this design its turn has added or changed while it works (`RunSummary.drew`),
   * whoever of the turn wrote them: a page that landed before the canvas opened is still drawn in.
   * Absent: none.
   */
  readonly drew?: ReadonlyArray<string>;
  /**
   * A subagent its agent can stop alone, its turn and the others going on: its work, by item
   * (`EngineStopInput.work`). Null where only its whole conversation stops it.
   */
  readonly alone: string | null;
}

export interface MateDesignHandsKey {
  readonly environmentId: string;
  /** The design's folder, relative to the Mate's workspace. */
  readonly path: string;
  /** The Mate's workspace (its server's `cwd`): what an absolute path in a call is read against. */
  readonly root: string | null;
  /** The Mate's project and organization, for its face and its crewmates'; null while unplaced. */
  readonly orgId: string | null;
  readonly projectId: string | null;
}

const NO_HANDS: ReadonlyArray<MateDesignHand> = [];

export const mateDesignHands: Projection<MateDesignHandsKey, ReadonlyArray<MateDesignHand>> = {
  name: "mateDesignHands",
  keyOf: (key) => JSON.stringify(key),
  equals: sameValue,
  derive: (read, { environmentId, path, root, orgId, projectId }) => {
    const mate =
      orgId === null || projectId === null
        ? undefined
        : read.derived(hqMateIdentities, orgId)[projectId];
    const overview =
      orgId === null || projectId === null
        ? null
        : read.derived(hqMateOverview, { orgId, projectId });
    const crewmates = overview?.crew?.status === "applied" ? overview.crew.crewmates : [];
    const mateFace = mate?.tint ?? recordedMateFace(undefined).tint;
    const hands: Array<MateDesignHand> = [];
    // The conversations the Mate says write in it now, from their call's first letters.
    const listed = read.derived(mateFeed("mateDesigns"), {
      family: "mateDesigns",
      environmentId,
      input: {},
    });
    const writingNow =
      listed.state === "known"
        ? (listed.value.designs.find((design) => design.path === path)?.writing ?? [])
        : [];
    // The conversations whose copies' writes the Mate told as its texts: theirs, said, not guessed.
    const design = read.fact("mateDesign", mateDesignId({ environmentId, path }));
    const wroteHere = new Set<string>();
    // Its pages, for a call that names one by its bare name.
    const pages = new Set<string>();
    if (design.kind === "known" && design.value.kind === "files")
      for (const [name, file] of design.value.files) {
        if (file.conversation !== undefined) wroteHere.add(file.conversation);
        if (/\.html?$/iu.test(name) && !name.includes("/")) pages.add(name);
      }
    for (const rowId of read.index("engineRowsOf", engineRowsKey(environmentId))) {
      const row = read.fact("mateEngineRow", rowId);
      if (row.kind !== "known") continue;
      const items: Array<Item> = [];
      for (const itemId of read.index(
        "engineItemsIn",
        engineFactId(environmentId, row.value.conversationId),
      )) {
        const item = read.fact("mateEngineItem", itemId);
        if (item.kind === "known") items.push(item.value);
      }
      const drew = turnDrew(read, environmentId, runsAtWork(row.value.activeRunId, items), path);
      const writers = designWriters({
        row: row.value,
        items,
        path,
        root,
        writesNow: writingNow.includes(row.value.conversationId),
        drewHere: drew.length > 0 || wroteHere.has(row.value.conversationId),
        pages,
      });
      if (writers.length === 0) continue;
      const profile = row.value.agent?.profile;
      const crewmate =
        profile?.kind === "crewmate"
          ? (crewmates.find((one) => one.handle === profile.id) ?? null)
          : null;
      const name =
        profile?.kind === "crewmate"
          ? (crewmate?.displayName ?? profile.name)
          : (mate?.name ?? "Your Mate");
      const face = crewmate?.tint ?? mateFace;
      const by = profile?.kind === "crewmate" ? "crewmate" : "mate";
      // A subagent wears a tint the Mate does not, by its place among the conversation's.
      const tints = MATE_TINT_IDS.filter((tint) => tint !== face);
      for (const {
        writer,
        helper,
        step,
        screen,
        looking,
        reading,
        copy,
        writing,
        wroteAt,
        waiting,
        alone,
      } of writers) {
        hands.push({
          screen,
          looking,
          ...(reading === null ? {} : { reading }),
          copy,
          writing,
          ...(wroteAt === undefined ? {} : { wroteAt }),
          waiting,
          alone,
          id: `${rowId}\u0000${writer}`,
          name:
            helper === null
              ? name
              : helper.words === null
                ? `${name}'s subagent`
                : handNameIn(helper.words, path),
          face: helper === null ? face : (tints[helper.index % tints.length] ?? face),
          words: helper === null ? null : helper.words,
          by: helper === null ? by : "subagent",
          of: helper === null ? null : name,
          ...(helper === null ? {} : { ofFace: face }),
          ...(step === undefined ? {} : { step }),
          conversation: row.value.conversationId,
          ...(drew.length === 0 ? {} : { drew }),
        });
      }
    }
    return hands.length === 0 ? NO_HANDS : hands;
  },
};

const NO_DREW: ReadonlyArray<string> = [];

/** The files of the design at `path` that the runs at work added or changed, each once. */
function turnDrew(
  read: ProjectionReads,
  environmentId: string,
  runs: ReadonlySet<string>,
  path: string,
): ReadonlyArray<string> {
  const design = path.split("/").at(-1);
  const files = new Set<string>();
  for (const runId of runs) {
    const run = read.fact("mateEngineRun", engineFactId(environmentId, runId));
    if (run.kind !== "known") continue;
    for (const drawn of run.value.summary.drew ?? [])
      if (drawn.design === design && drawn.how !== "removed") files.add(drawn.file);
  }
  return files.size === 0 ? NO_DREW : [...files].toSorted();
}

export interface TurnDesignFoldersKey {
  readonly environmentId: string;
  readonly conversationId: string;
}

/** The designs a turn works in, by their `design/<name>` folders: those it writes, and every one. */
export interface TurnDesignFolders {
  /** The designs it writes in: a call's edit names a file of it, or the Mate saw its agent draw one. */
  readonly wrote: ReadonlyArray<string>;
  /** Every design its calls name, read or written. */
  readonly named: ReadonlyArray<string>;
  /** Words sent from this window began its turn, or went into it: the turn is this window's. */
  readonly sentHere: boolean;
}

const NO_FOLDERS: TurnDesignFolders = { wrote: [], named: [], sentHere: false };

/**
 * The designs the conversation's own turn works in now, by their `design/<name>` folders: what the
 * calls of its running turn and of the subagents still at work name, and of those what they write
 * (an edit's files, or what the Mate saw its runs at work draw, `RunSummary.drew`: a command's
 * write too); the last run sent from this window counts after it ended, until the next run. A
 * crewmate or another conversation is not this turn: their designs are not here.
 */
export const turnDesignFolders: Projection<TurnDesignFoldersKey, TurnDesignFolders> = {
  name: "turnDesignFolders",
  keyOf: (key) => JSON.stringify(key),
  equals: sameValue,
  derive: (read, { environmentId, conversationId }) => {
    const row = read.fact("mateEngineRow", engineFactId(environmentId, conversationId));
    if (row.kind !== "known") return NO_FOLDERS;
    const all: Array<Item> = [];
    for (const itemId of read.index("engineItemsIn", engineFactId(environmentId, conversationId))) {
      const item = read.fact("mateEngineItem", itemId);
      if (item.kind === "known") all.push(item.value);
    }
    /** The runs and the person's words this window's sends were answered with. */
    const sentRuns = new Set<string>();
    const sentWords = new Set<string>();
    for (const requestId of read.index("operations", sentWordsKey(environmentId, conversationId))) {
      const record = read.operation(requestId);
      const sent =
        operationResult(record, "mate-engine-send") ?? operationResult(record, "mate-engine-steer");
      if (sent?.runId !== undefined) sentRuns.add(sent.runId);
      if (sent?.itemId !== undefined) sentWords.add(sent.itemId);
    }
    const sentFrom = (runId: string) => {
      if (sentRuns.has(runId)) return true;
      const run = read.fact("mateEngineRun", engineFactId(environmentId, runId));
      return (
        run.kind === "known" &&
        run.value.trigger.kind === "person" &&
        sentWords.has(run.value.trigger.itemId)
      );
    };
    const working = runsAtWork(row.value.activeRunId, all);
    // The last run sent from here is its turn after it ended too, until the next one: a quick
    // turn ends before its window lists what it made.
    const runs = new Set(working);
    const latest = row.value.latestRun?.id ?? null;
    if (latest !== null && !working.has(latest) && sentFrom(latest)) runs.add(latest);
    const sentHere = [...runs].some(sentFrom);
    const named = new Set<string>();
    const wrote = new Set<string>();
    for (const runId of runs) {
      const run = read.fact("mateEngineRun", engineFactId(environmentId, runId));
      if (run.kind !== "known") continue;
      for (const drawn of run.value.summary.drew ?? []) wrote.add(`design/${drawn.design}`);
    }
    for (const item of all) {
      if (item.kind !== "call" || item.runId === null || !runs.has(item.runId)) continue;
      for (const changed of extractChangedFiles({ data: item.shows ?? null }))
        for (const folder of designFoldersNamed(changed)) {
          named.add(folder);
          if (item.step === "edit") wrote.add(folder);
        }
      for (const folder of designFoldersNamed(callWords(item))) named.add(folder);
    }
    for (const folder of wrote) named.add(folder);
    return named.size === 0 && !sentHere
      ? NO_FOLDERS
      : { wrote: [...wrote].toSorted(), named: [...named].toSorted(), sentHere };
  },
};
