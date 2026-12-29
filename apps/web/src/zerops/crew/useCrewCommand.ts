import { useAtomValue } from "@effect/atom-react";
import type { Known } from "@t3tools/client-runtime/zerops/knowledge";
import { Atom } from "effect/reactivity";
import { pressFailureWords } from "@t3tools/client-runtime/data";
/**
 * Presses on a crew surface, and the crew home's files for its editors.
 *
 * Each caller holds its own pending and error state, so a sheet or a row shows
 * its own outcome inline; the state a command changes arrives on the crew feed,
 * never through this hook. A refusal reads as one sentence
 * (`crewRefusalSentence`): the engine's detail, or its reason's own words.
 *
 * A press may name its `origin` — the row or button it came from — so its
 * failure shows there (`errorAt`), not in a line of its own. A failure stands
 * until the surface's next request: no clock takes it from someone who has not
 * read it yet.
 */
import { crewRefusalSentence } from "@t3tools/client-runtime/zerops/crew/phrases";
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
  type CrewCopyHolds,
  type CrewFiles,
  type CrewRefusalReason,
  type EnvironmentId,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import * as Schema from "effect/Schema";
import { useCallback, useRef, useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { crewCommands, crewFilesAtom } from "./crewCommands";
import { useMateRunsCrewPresses } from "./useMateMakesCrews";

const isCrewCommandError = Schema.is(CrewCommandError);

/** A failed crew request as the one sentence its surface shows (`crewPressFailedWords`). */
export function crewFailureSentence(cause: unknown): string {
  return crewPressFailedWords(crewFailureCauseOf(cause));
}

const NO_ANSWER: ReadonlySet<unknown> = new Set([
  "RpcClientError",
  "TimeoutError",
  "TimeoutException",
]);

/**
 * Why a message to a crewmate did not go, and whether that is known at all: a link that went under
 * it, or a wait that ran out, leaves it in doubt. The crew takes the same words twice, so the
 * person looks before they send them again.
 */
export function crewSendFailure(failed: {
  readonly interrupted: boolean;
  readonly cause: unknown;
}): { readonly why: string; readonly unsure: boolean } {
  const { interrupted, cause } = failed;
  const unsure =
    interrupted ||
    (typeof cause === "object" && cause !== null && "_tag" in cause && NO_ANSWER.has(cause._tag));
  return unsure
    ? { why: "It may have arrived: look in the conversation before you send it again.", unsure }
    : { why: crewFailureSentence(cause), unsure };
}

/**
 * A failed request as a surface keeps it: the engine's reason, and the source's own words
 * (`pressFailureWords`); neither where nobody answered it.
 */
export interface CrewFailureCause {
  readonly reason: CrewRefusalReason | null;
  readonly detail: string | null;
  /** On a removal: the copies whose files its question didn't name. */
  readonly copies?: ReadonlyArray<CrewCopyHolds>;
}

export function crewFailureCauseOf(cause: unknown): CrewFailureCause {
  return isCrewCommandError(cause)
    ? {
        reason: cause.reason,
        detail: cause.detail,
        ...(cause.copies === undefined ? {} : { copies: cause.copies }),
      }
    : { reason: null, detail: pressFailureWords(cause) };
}

interface CrewFailure {
  readonly sentence: string;
  /** The row or button the press came from; `null` for none. */
  readonly origin: string | null;
}

/** The failure shown at `origin` — at the press's own row, or, owned by none, at `null`. */
function crewFailureAt(failure: CrewFailure | null, origin: string | null): string | null {
  return failure !== null && failure.origin === origin ? failure.sentence : null;
}

type CrewCommandTag = CrewCommand["_tag"];

/** Files a surface writes into the crew its requests reach, which names them. */
type CrewFilesWritten = Pick<CrewFiles, "files">;

export const UNREAD_FILES = Atom.make<Known<CrewFiles>>({
  state: "unread",
  waitingFor: "mate-session",
});
export interface UseCrewCommand {
  readonly files: Known<CrewFiles>;
  /**
   * Sends one press; its result, or `null` when it failed or was interrupted.
   * `origin` names the row or button it came from, where its failure shows.
   */
  readonly send: (command: CrewCommand, origin?: string) => Promise<CrewCommandResult | null>;
  /** The crew home's files; `null` when the read failed. */
  readonly readFiles: () => Promise<CrewFiles | null>;
  /**
   * Writes the files listed and leaves the rest, then has the Mate press `then` in order, as one
   * job of its own (`CrewFilesPut.presses`); whether all of it took.
   */
  readonly writeFiles: (
    files: CrewFilesWritten,
    then?: ReadonlyArray<CrewCommand>,
    origin?: string,
  ) => Promise<boolean>;
  /** The presses in order, as one job of the Mate's (a put of no files); whether all took. */
  readonly sendAll: (presses: ReadonlyArray<CrewCommand>, origin?: string) => Promise<boolean>;
  /**
   * Writes a new crew's home under an id the Mate picks (a put naming no crew) and answers that id;
   * `null` where it was refused (the failure shows at `origin`) or never answered.
   */
  readonly writeNewCrew: (files: CrewFilesWritten, origin?: string) => Promise<string | null>;
  /**
   * Writes a new crew's home under an id the Mate picks and applies it there with `apply` (a bare
   * Apply unless given), as one put the Mate carries through, and answers the id; `null` where it
   * was refused or never answered. A refused Apply takes the home back on the Mate.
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

/** A press as the Mate hears it, an Apply carrying the Mate's face. */
const withTint = (command: CrewCommand, mateTint?: MateTintId): CrewCommand =>
  command._tag === "apply" && mateTint !== undefined ? { ...command, mateTint } : command;

/** A press as the Mate hears it: naming its crew, an Apply carrying the Mate's face. */
function crewCommandInput(
  command: CrewCommand,
  crewId: string,
  mateTint?: MateTintId,
): CrewCommandInput {
  return { ...withTint(command, mateTint), crewId };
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
 * Why a crew press did not take, in words beside it: the crew's refusal, or — with no answer at
 * all — that the Mate restarted or went away before it answered. Never nothing, never a decoder's
 * text.
 */
export function crewPressFailedWords(failure: CrewFailureCause | null): string {
  if (failure === null) return CREW_PRESS_CUT;
  return failure.reason === null
    ? (failure.detail ?? CREW_PRESS_CUT)
    : crewRefusalSentence(failure.reason, failure.detail);
}

/** One crew's requests, without the pending and shown failure a surface of that crew keeps. */
export type CrewRequests = Pick<UseCrewCommand, "send" | "readFiles" | "lastFailure"> & {
  readonly writeFiles: (files: CrewFilesWritten) => Promise<boolean>;
};

/**
 * Requests to any crew, named at the press rather than by the surface: where a press reaches
 * crews of several Mates (the Board's Take). Each crew's requests keep their own last failure.
 */
export function useCrewRequests(): (environmentId: EnvironmentId, crewId: string) => CrewRequests {
  const runCommand = useMateCommand(crewCommands.command, "zerops crew command");
  const runFilesGet = useAtomCommand(crewCommands.filesGet, "zerops crew files get");
  const runFilesPut = useMateCommand(crewCommands.filesPut, "zerops crew files put");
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
  const runCommand = useMateCommand(crewCommands.command, "zerops crew command");
  const runFilesGet = useAtomCommand(crewCommands.filesGet, "zerops crew files get");
  const runFilesPut = useMateCommand(crewCommands.filesPut, "zerops crew files put");
  const runsPresses = useMateRunsCrewPresses(environmentId);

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

  /**
   * One put: `files` written to `named` (a new crew the Mate names where absent), then `then`
   * pressed there by the Mate. A Mate from before it carried presses (`capabilities.crewCreate`)
   * takes the files only, and each press follows from here, a new crew whose first was refused
   * taken back. The crew's id; `null` where any of it was refused or never answered.
   */
  const put = useCallback(
    async (
      named: string | undefined,
      files: CrewFilesWritten["files"],
      then: ReadonlyArray<CrewCommand>,
      origin: string | null,
    ): Promise<string | null> => {
      if (environmentId === null) return null;
      const presses = then.map((command) => withTint(command, mateTint));
      const carried = runsPresses && presses.length > 0;
      // Files a press then refused stay written: the editor reads them again, its refusal kept
      // (no `track`), so its next save starts from what the Mate holds.
      const reread = async () => {
        if (named !== undefined && files.length > 0 && readsFiles)
          await runFilesGet({ environmentId, crewId: named });
        return null;
      };
      // Presses alone on a Mate that runs none in a put: no write goes first.
      const skipsWrite = !carried && files.length === 0 && named !== undefined;
      const written = skipsWrite
        ? { ok: true as const, value: undefined }
        : await track(
            "filesPut",
            () =>
              runFilesPut({
                environmentId,
                input: {
                  ...(named === undefined ? {} : { crewId: named }),
                  files,
                  ...(carried ? { presses } : {}),
                },
              }),
            origin,
          );
      if (!written.ok) return carried ? reread() : null;
      // A Mate that answers no crew made none: Create is offered only where it names one.
      const crewId = named ?? written.value?.crewId;
      if (crewId === undefined) return null;
      if (carried) return crewId;
      for (const [index, command] of presses.entries()) {
        const pressed = await track(
          command._tag,
          () => runCommand({ environmentId, input: { ...command, crewId } }),
          origin,
        );
        if (pressed.ok) continue;
        // Only the crew's own refusal (a reason) says nothing was made.
        if (named === undefined && index === 0 && lastCause.current?.reason != null) {
          await runCommand({ environmentId, input: { _tag: "removeCrew", crewId } });
        }
        return reread();
      }
      return crewId;
    },
    [environmentId, mateTint, readsFiles, runCommand, runFilesGet, runFilesPut, runsPresses, track],
  );

  const writeFiles = useCallback(
    async (files: CrewFilesWritten, then: ReadonlyArray<CrewCommand> = [], origin?: string) =>
      (await put(crewId, files.files, then, origin ?? null)) !== null,
    [crewId, put],
  );

  const sendAll = useCallback(
    async (presses: ReadonlyArray<CrewCommand>, origin?: string) =>
      (await put(crewId, [], presses, origin ?? null)) !== null,
    [crewId, put],
  );

  const writeNewCrew = useCallback(
    (written: CrewFilesWritten, origin?: string) =>
      put(undefined, written.files, [], origin ?? null),
    [put],
  );

  const createCrew = useCallback(
    (
      written: CrewFilesWritten,
      origin?: string,
      apply: Extract<CrewCommand, { _tag: "apply" }> = { _tag: "apply" },
    ) => put(undefined, written.files, [apply], origin ?? null),
    [put],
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
    sendAll,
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
