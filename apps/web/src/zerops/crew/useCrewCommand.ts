import { useAtomValue } from "@effect/atom-react";
import type { Known } from "@t3tools/client-runtime/zerops/knowledge";
import { Atom } from "effect/reactivity";
import { crewmatesOfMate, pressFailureWords } from "@t3tools/client-runtime/data";
import type { MateCrewmate } from "@t3tools/shared/crewHome";
/**
 * Presses on a crew surface, and the crew home's files for its editors.
 *
 * Each caller holds its own pending and error state, so a sheet or a row shows
 * its own outcome inline; the state a command changes arrives on the crew feed,
 * never through this hook. A refusal reads as one sentence
 * (`crewRefusalSentence`): the engine's detail, or its reason's own words.
 *
 * A press may name its `origin` — the row or button it came from — so its
 * failure shows there (`errorAt`), not in a line of its own. A failure lasts
 * until the next request or for {@link CREW_FAILURE_SHOWN_MS}, whichever comes
 * first: a refusal is news about a press, not a state of the crew.
 */
import { CREW_TASK_WORDS, crewRefusalSentence } from "@t3tools/client-runtime/zerops/crew/phrases";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import {
  CrewCommandError,
  type CrewCommand,
  type CrewCommandResult,
  type CrewCommandInput,
  type CrewFiles,
  type CrewRefusalReason,
  type EnvironmentId,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import * as Schema from "effect/Schema";
import { useCallback, useEffect, useRef, useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { crewCommands, crewFilesAtom } from "./crewCommands";
import { createCrewOn } from "./crewCreate";

const isCrewCommandError = Schema.is(CrewCommandError);

/** A failed crew request as the one sentence its surface shows (`crewPressFailedWords`). */
export function crewFailureSentence(cause: unknown): string {
  return crewPressFailedWords(crewFailureCauseOf(cause));
}

/**
 * A failed request as a surface keeps it: the engine's reason, and the source's own words
 * (`pressFailureWords`); neither where nobody answered it.
 */
export interface CrewFailureCause {
  readonly reason: CrewRefusalReason | null;
  readonly detail: string | null;
  /** A Mate not yet updated refused it before its crew saw it (`crewStartNeedsUpdate`). */
  readonly needsUpdate?: true;
}

/**
 * The start fields this client stopped sending when crew runs lost their spend and time limits and
 * the lead's ask became the crew's setting. A Mate whose release predates that still requires them.
 */
const REMOVED_START_FIELDS = ["budgetUsd", "timeLimitHours", "leadMayStart"] as const;

/**
 * A Mate not yet updated refused a start in its command decoder, before any crew saw it: its RPC
 * answers with a defect, the decoder's own text naming a removed start field as missing (`Missing
 * key at ["start"]["options"]["budgetUsd"]`). No crew refusal and no lost answer reads that way.
 * It holds until every Mate has taken the release that dropped them, which each takes when idle.
 */
function crewStartNeedsUpdate(cause: unknown): boolean {
  return (
    typeof cause === "string" &&
    cause.includes("Missing key") &&
    REMOVED_START_FIELDS.some((field) => cause.includes(`["${field}"]`))
  );
}

export function crewFailureCauseOf(cause: unknown): CrewFailureCause {
  if (crewStartNeedsUpdate(cause)) return { reason: null, detail: null, needsUpdate: true };
  return isCrewCommandError(cause)
    ? { reason: cause.reason, detail: cause.detail }
    : { reason: null, detail: pressFailureWords(cause) };
}

/** How long a refused press says so. */
const CREW_FAILURE_SHOWN_MS = 10_000;

interface CrewFailure {
  readonly sentence: string;
  /** The row or button the press came from; `null` for none. */
  readonly origin: string | null;
}

/** The failure shown at `origin` — at the press's own row, or, owned by none, at `null`. */
function crewFailureAt(failure: CrewFailure | null, origin: string | null): string | null {
  return failure !== null && failure.origin === origin ? failure.sentence : null;
}

export type CrewCommandTag = CrewCommand["_tag"];

/** Files a surface writes into the crew its requests reach, which names them. */
export type CrewFilesWritten = Pick<CrewFiles, "files">;

const UNREAD_FILES = Atom.make<Known<CrewFiles>>({ state: "unread", waitingFor: "mate-session" });
export interface UseCrewCommand {
  readonly files: Known<CrewFiles>;
  /**
   * Sends one press; its result, or `null` when it failed or was interrupted.
   * `origin` names the row or button it came from, where its failure shows.
   */
  readonly send: (command: CrewCommand, origin?: string) => Promise<CrewCommandResult | null>;
  /** The crew home's files; `null` when the read failed. */
  readonly readFiles: () => Promise<CrewFiles | null>;
  /** Writes the files listed and leaves the rest; whether it saved. */
  readonly writeFiles: (files: CrewFilesWritten) => Promise<boolean>;
  /**
   * Writes a new crew's home under an id the Mate picks (a put naming no crew) and answers that id;
   * `null` where it was refused (the failure shows at `origin`) or never answered.
   */
  readonly writeNewCrew: (files: CrewFilesWritten, origin?: string) => Promise<string | null>;
  /**
   * Writes a new crew's home (`writeNewCrew`), applies it under its id with `apply` (a bare Apply
   * unless given), and answers it; `null` where either was refused or never answered. A refused
   * Apply takes the home back (`createCrewOn`).
   */
  readonly createCrew: (
    files: CrewFilesWritten,
    origin?: string,
    apply?: Extract<CrewCommand, { _tag: "apply" }>,
  ) => Promise<string | null>;
  /** Anything of this caller's is in flight. */
  readonly pending: boolean;
  readonly isPending: (tag: CrewCommandTag | "filesGet" | "filesPut") => boolean;
  /** The last failure's sentence, wherever it came from, while it shows. */
  readonly error: string | null;
  /** The last failure's sentence at `origin` (`crewFailureAt`); `null` for an unplaced one's line. */
  readonly errorAt: (origin: string | null) => string | null;
  /**
   * The last request's failure, read after its press settles: its refusal reason (e.g.
   * `unlanded-commits`) and the source's words; `null` when it did not fail.
   */
  readonly lastFailure: () => CrewFailureCause | null;
  readonly clearError: () => void;
}

type RequestKey = CrewCommandTag | "filesGet" | "filesPut";

/** A press as the Mate hears it: naming its crew, an Apply carrying the Mate's face. */
function crewCommandInput(
  command: CrewCommand,
  crewId: string,
  mateTint?: MateTintId,
): CrewCommandInput {
  const named = { ...command, crewId };
  return named._tag === "apply" && mateTint !== undefined ? { ...named, mateTint } : named;
}

/** Files to write, naming their crew. */
const crewFilesInput = (written: CrewFilesWritten, crewId: string): CrewFiles => ({
  crewId,
  files: written.files,
});

/** A press the Mate never answered: a restart or a lost connection cut it. */
const CREW_PRESS_CUT =
  "The Mate restarted or went away before it answered. Check the crew's line, then press again.";

/**
 * Why a crew press did not take, in words beside it: the crew's refusal, that the Mate needs its
 * update before it starts this, or — with no answer at all — that the Mate restarted or went away
 * before it answered. Never nothing, never a decoder's text. `mateName` names the Mate in the
 * update's words, which only a start meets.
 */
export function crewPressFailedWords(
  failure: CrewFailureCause | null,
  mateName: string = MATE_WORD,
): string {
  if (failure === null) return CREW_PRESS_CUT;
  if (failure.needsUpdate === true) return CREW_TASK_WORDS.needsUpdate(mateName);
  return failure.reason === null
    ? (failure.detail ?? CREW_PRESS_CUT)
    : crewRefusalSentence(failure.reason, failure.detail);
}

/** One crew's requests, without the pending and shown failure a surface of that crew keeps. */
export type CrewRequests = Pick<
  UseCrewCommand,
  "send" | "readFiles" | "writeFiles" | "lastFailure"
>;

/**
 * Requests to any crew, named at the press rather than by the surface: where a press reaches
 * crews of several Mates (the Board's Take). Each crew's requests keep their own last failure.
 */
export function useCrewRequests(): (environmentId: EnvironmentId, crewId: string) => CrewRequests {
  const runCommand = useAtomCommand(crewCommands.command, "zerops crew command");
  const runFilesGet = useAtomCommand(crewCommands.filesGet, "zerops crew files get");
  const runFilesPut = useAtomCommand(crewCommands.filesPut, "zerops crew files put");
  return useCallback(
    (environmentId, crewId) => {
      let last: CrewFailureCause | null = null;
      const settle = <A>(result: AtomCommandResult<A, unknown>): A | null => {
        if (result._tag === "Success") return result.value;
        if (!isAtomCommandInterrupted(result)) {
          last = crewFailureCauseOf(squashAtomCommandFailure(result));
        }
        return null;
      };
      return {
        send: async (command) => {
          last = null;
          return settle(
            await runCommand({ environmentId, input: crewCommandInput(command, crewId) }),
          );
        },
        readFiles: async () => {
          last = null;
          return settle(await runFilesGet({ environmentId, crewId }));
        },
        writeFiles: async (files) => {
          last = null;
          const put = await runFilesPut({ environmentId, input: crewFilesInput(files, crewId) });
          settle(put);
          return put._tag === "Success";
        },
        lastFailure: () => last,
      };
    },
    [runCommand, runFilesGet, runFilesPut],
  );
}

/**
 * The Mate's crewmates (`crewmates.yaml`), which every crew's files carry, as `crewId`'s files read
 * them; `null` while unread or for no crew to read them from. A new crew the page holds has no files
 * on the Mate: it reads them through a crew that stands.
 */
export function useMateCrewmates(
  environmentId: EnvironmentId | null,
  crewId: string | null,
): ReadonlyArray<MateCrewmate> | null {
  return crewmatesOfMate(
    useAtomValue(
      environmentId === null || crewId === null
        ? UNREAD_FILES
        : crewFilesAtom(environmentId)(crewId),
    ),
  );
}

/**
 * `mateTint`: the Mate's own face, which an Apply carries so no crewmate given a tint takes it.
 * `crewId`: the crew every press and file names; there is no default, since task ids and handles
 * repeat across a Mate's crews.
 * `readsFiles`: an editor's; a surface that only presses reads no files.
 */
export function useCrewCommand(
  environmentId: EnvironmentId | null,
  mateTint: MateTintId | undefined,
  crewId: string,
  readsFiles = false,
): UseCrewCommand {
  const files = useAtomValue(
    environmentId === null || !readsFiles ? UNREAD_FILES : crewFilesAtom(environmentId)(crewId),
  );
  const [inFlight, setInFlight] = useState<ReadonlyMap<RequestKey, number>>(new Map());
  const [failure, setFailure] = useState<CrewFailure | null>(null);
  const lastCause = useRef<CrewFailureCause | null>(null);
  const runCommand = useAtomCommand(crewCommands.command, "zerops crew command");
  const runFilesGet = useAtomCommand(crewCommands.filesGet, "zerops crew files get");
  const runFilesPut = useAtomCommand(crewCommands.filesPut, "zerops crew files put");

  const track = useCallback(
    async <A>(
      key: RequestKey,
      run: () => Promise<AtomCommandResult<A, unknown>>,
      origin: string | null,
    ): Promise<{ readonly ok: true; readonly value: A } | { readonly ok: false }> => {
      const count = (delta: number) =>
        setInFlight((current) => {
          const next = new Map(current);
          const value = (next.get(key) ?? 0) + delta;
          if (value > 0) next.set(key, value);
          else next.delete(key);
          return next;
        });
      setFailure(null);
      lastCause.current = null;
      count(1);
      const result = await run();
      count(-1);
      if (result._tag === "Success") return { ok: true, value: result.value };
      if (!isAtomCommandInterrupted(result)) {
        const cause = squashAtomCommandFailure(result);
        lastCause.current = crewFailureCauseOf(cause);
        setFailure({ sentence: crewFailureSentence(cause), origin });
      }
      return { ok: false };
    },
    [],
  );

  useEffect(() => {
    if (failure === null) return;
    const timer = setTimeout(() => setFailure(null), CREW_FAILURE_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [failure]);

  const send = useCallback(
    async (command: CrewCommand, origin?: string) => {
      if (environmentId === null) return null;
      const input = crewCommandInput(command, crewId, mateTint);
      const outcome = await track(
        command._tag,
        () => runCommand({ environmentId, input }),
        origin ?? null,
      );
      return outcome.ok ? outcome.value : null;
    },
    [crewId, environmentId, mateTint, runCommand, track],
  );

  const readFiles = useCallback(async () => {
    if (environmentId === null) return null;
    const outcome = await track("filesGet", () => runFilesGet({ environmentId, crewId }), null);
    return outcome.ok ? outcome.value : null;
  }, [crewId, environmentId, runFilesGet, track]);

  const writeFiles = useCallback(
    async (files: CrewFilesWritten) => {
      if (environmentId === null) return false;
      const outcome = await track(
        "filesPut",
        () => runFilesPut({ environmentId, input: crewFilesInput(files, crewId) }),
        null,
      );
      return outcome.ok;
    },
    [crewId, environmentId, runFilesPut, track],
  );

  const writeNewCrew = useCallback(
    async (written: CrewFilesWritten, origin?: string) => {
      if (environmentId === null) return null;
      const put = await track(
        "filesPut",
        () => runFilesPut({ environmentId, input: { files: written.files } }),
        origin ?? null,
      );
      // A Mate that answers no crew made none: Create is offered only where it names one.
      return put.ok && put.value !== undefined ? put.value.crewId : null;
    },
    [environmentId, runFilesPut, track],
  );

  const createCrew = useCallback(
    async (
      written: CrewFilesWritten,
      origin?: string,
      apply: Extract<CrewCommand, { _tag: "apply" }> = { _tag: "apply" },
    ) => {
      if (environmentId === null) return null;
      return createCrewOn({
        write: () => writeNewCrew(written, origin),
        apply: async (made) => {
          const input = crewCommandInput(apply, made, mateTint);
          const applied = await track(
            "apply",
            () => runCommand({ environmentId, input }),
            origin ?? null,
          );
          // Refused only by the crew's own refusal (a reason), or by a Mate whose decoder never
          // took the Apply: any other failure may have come after the Mate made the crew.
          if (applied.ok) return "made";
          const cause = lastCause.current;
          return cause?.reason == null && cause?.needsUpdate !== true ? "unanswered" : "refused";
        },
        // Untracked: the Apply's refusal stays the one shown.
        remove: async (made) => {
          await runCommand({
            environmentId,
            input: crewCommandInput({ _tag: "removeCrew" }, made),
          });
        },
      });
    },
    [environmentId, mateTint, runCommand, track, writeNewCrew],
  );

  const readFailure =
    files.state === "failed"
      ? files.failure.kind === "refused"
        ? files.failure.words
        : "The Mate could not report the crew files."
      : null;
  const shownFailure =
    failure ?? (readFailure === null ? null : { sentence: readFailure, origin: null });
  return {
    files,
    send,
    readFiles,
    writeFiles,
    writeNewCrew,
    createCrew,
    pending: inFlight.size > 0,
    isPending: (key) => inFlight.has(key),
    error: shownFailure?.sentence ?? null,
    errorAt: (origin) => crewFailureAt(shownFailure, origin),
    lastFailure: () => lastCause.current,
    clearError: () => setFailure(null),
  };
}
