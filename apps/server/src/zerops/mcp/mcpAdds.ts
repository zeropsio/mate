/**
 * What became of each proposal card's Add (`McpServerAddInput.proposal`): the Mate carries it to
 * its end once it has it, whatever becomes of the tab that pressed, and keeps how it ended in its
 * state directory (`mcp-adds.json`) — so every screen reads the end from the Mate's own list, also
 * after its restart. A key the person typed is never kept: an add the restart cut before its
 * server was written ended failed, for the person to press again.
 *
 * @module mcpAdds
 */
import type { McpServerAdd, McpServersError, McpServersList } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { writeFileStringAtomically } from "../../atomicWrite.ts";
import { readKeptLedger } from "../keptFile.ts";

/** How many cards are kept: the oldest go first. */
const KEPT_ADDS = 200;

const KeptAdd = Schema.Struct({
  /** The server it adds. */
  name: Schema.String,
  state: Schema.Literals(["adding", "added", "failed"]),
  message: Schema.optionalKey(Schema.String),
});
type KeptAdd = typeof KeptAdd.Type;

const decodeAdd = Schema.decodeUnknownOption(KeptAdd);
const encodeAdds = Schema.encodeSync(Schema.fromJsonString(Schema.Record(Schema.String, KeptAdd)));

/** Where the adds are kept: what an earlier run of the Mate left, and each change's write. */
export interface McpAddsFile {
  readonly read: Effect.Effect<Readonly<Record<string, unknown>>>;
  readonly write: (adds: Readonly<Record<string, KeptAdd>>) => Effect.Effect<void>;
}

const CUT = "The Mate restarted before it was added.";
const BROKE = "It could not be added.";

export const makeMcpAdds = Effect.fnUntraced(function* (file: McpAddsFile) {
  const kept = new Map<string, KeptAdd>();
  for (const [proposal, value] of Object.entries(yield* file.read)) {
    const add = decodeAdd(value);
    if (Option.isSome(add)) kept.set(proposal, add.value);
  }
  /** The adds this run of the Mate carries out now, by proposal. */
  const running = new Map<string, Deferred.Deferred<McpServersList, McpServersError>>();

  const keep = (proposal: string, add: KeptAdd) =>
    Effect.suspend(() => {
      kept.delete(proposal);
      kept.set(proposal, add);
      for (const oldest of kept.keys()) {
        if (kept.size <= KEPT_ADDS) break;
        kept.delete(oldest);
      }
      return file.write(Object.fromEntries(kept));
    });

  return {
    /**
     * Carries out `add` for card `proposal` once, apart from the press that asked: a press while it
     * runs waits for the same end, and a press after it was added answers `list`. One after a
     * failure adds again.
     */
    run: (
      proposal: string,
      name: string,
      add: Effect.Effect<McpServersList, McpServersError>,
      list: Effect.Effect<McpServersList, McpServersError>,
    ): Effect.Effect<McpServersList, McpServersError> =>
      Effect.suspend(() => {
        const first = running.get(proposal);
        if (first !== undefined) return Deferred.await(first);
        if (kept.get(proposal)?.state === "added") return list;
        const end = Deferred.makeUnsafe<McpServersList, McpServersError>();
        running.set(proposal, end);
        const carried = keep(proposal, { name, state: "adding" }).pipe(
          Effect.andThen(add),
          Effect.onExit((exit) => {
            const ended: KeptAdd | null =
              exit._tag === "Success"
                ? { name, state: "added" }
                : // The Mate is stopping: its next run says how far this one came.
                  Cause.hasInterruptsOnly(exit.cause)
                  ? null
                  : {
                      name,
                      state: "failed",
                      message: Option.match(Cause.findErrorOption(exit.cause), {
                        onNone: () => BROKE,
                        onSome: (error) => error.detail,
                      }),
                    };
            return (ended === null ? Effect.void : keep(proposal, ended)).pipe(
              Effect.andThen(Effect.sync(() => running.delete(proposal))),
              Effect.andThen(Deferred.done(end, exit)),
            );
          }),
        );
        return Effect.andThen(Effect.forkDetach(carried), Deferred.await(end));
      }),
    /** Completes once every add running now ended, either way. */
    settled: Effect.suspend(() =>
      Effect.forEach([...running.values()], (end) => Effect.exit(Deferred.await(end)), {
        discard: true,
      }),
    ),
    /** Whether a restart cut an add whose end is not kept yet. */
    cut: () =>
      [...kept].some(([proposal, add]) => add.state === "adding" && !running.has(proposal)),
    /** Keeps how each add a restart cut ended, over the servers set up now; answers the added ones. */
    settleCut: (servers: ReadonlyArray<{ readonly name: string }>) =>
      Effect.gen(function* () {
        const added: Array<{ readonly proposal: string; readonly name: string }> = [];
        for (const [proposal, { name, state }] of [...kept]) {
          if (state !== "adding" || running.has(proposal)) continue;
          const there = servers.some((server) => server.name === name);
          if (there) added.push({ proposal, name });
          yield* keep(
            proposal,
            there ? { name, state: "added" } : { name, state: "failed", message: CUT },
          );
        }
        return added;
      }),
    /** Each card's end, over the servers set up now: an add a restart cut ended as they show it. */
    shown: (servers: ReadonlyArray<{ readonly name: string }>): ReadonlyArray<McpServerAdd> =>
      [...kept].flatMap(([proposal, { name, state, message }]): ReadonlyArray<McpServerAdd> => {
        if (state !== "adding")
          return [{ proposal, state, ...(message === undefined ? {} : { message }) }];
        if (running.has(proposal)) return [];
        return servers.some((server) => server.name === name)
          ? [{ proposal, state: "added" }]
          : [{ proposal, state: "failed", message: CUT }];
      }),
  };
});

/** Adds kept by this run of the Mate alone. */
export const memoryAddsFile: McpAddsFile = {
  read: Effect.succeed({}),
  write: () => Effect.void,
};

/** The adds in `mcp-adds.json` of the server's state directory; a write that fails is told. */
export const nodeAddsFile = Effect.fnUntraced(function* (stateDir: string) {
  const path = yield* Path.Path;
  const services = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const filePath = path.join(stateDir, "mcp-adds.json");
  // A file that can be neither read nor set aside is left as it is.
  let writable = true;
  return {
    read: readKeptLedger(filePath).pipe(
      Effect.catch(() =>
        Effect.sync((): Readonly<Record<string, unknown>> => {
          writable = false;
          return {};
        }),
      ),
      Effect.provide(services),
    ),
    write: (adds) =>
      Effect.suspend(() =>
        writable
          ? writeFileStringAtomically({
              filePath,
              contents: encodeAdds(adds),
              replaceSymlink: true,
            })
          : Effect.void,
      ).pipe(
        Effect.provide(services),
        Effect.catch((error) =>
          Effect.logWarning("zerops mcp: how a card's add stands could not be kept", {
            message: error.message,
          }),
        ),
      ),
  } satisfies McpAddsFile;
});
