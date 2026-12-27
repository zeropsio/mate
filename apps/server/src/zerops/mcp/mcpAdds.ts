/**
 * What became of each proposal card's Add (`McpServerAddInput.proposal`): the Mate carries it to
 * its end once it has it, whatever becomes of the tab that pressed, and keeps how it ended in its
 * state directory (`mcp-adds.json`) — so every screen reads the end from the Mate's own list, also
 * after its restart. A card whose add ended added also waits (`waits`), until its conversation was
 * told, nobody can be, or its server was removed. Every end is kept: one forgotten would offer its
 * card's Add again. A key the person typed is never kept: an add the restart cut before its server
 * was written ended failed, for the person to press again.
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

const KeptAdd = Schema.Struct({
  /** The server it adds. */
  name: Schema.String,
  state: Schema.Literals(["adding", "added", "failed"]),
  message: Schema.optionalKey(Schema.String),
  /** Its conversation is still to hear the server is ready (`mcpReady`). */
  waits: Schema.optionalKey(Schema.Literal(true)),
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
      kept.set(proposal, add);
      return file.write(Object.fromEntries(kept));
    });
  const waiting = (server?: string) =>
    [...kept].flatMap(([proposal, { name, waits }]) =>
      waits === true && (server === undefined || server === name) ? [proposal] : [],
    );
  const heard = (proposal: string) =>
    Effect.suspend(() => {
      const add = kept.get(proposal);
      if (add?.waits !== true) return Effect.void;
      const { waits: _, ...ended } = add;
      return keep(proposal, ended);
    });

  return {
    /**
     * Carries out `add` for card `proposal` once, apart from the press that asked: a press while it
     * runs waits for the same end, and a press after it was added answers `list`. One after a
     * failure adds again. `added` runs once its end is kept, whoever still waits for it.
     */
    run: (
      proposal: string,
      name: string,
      add: Effect.Effect<McpServersList, McpServersError>,
      list: Effect.Effect<McpServersList, McpServersError>,
      added: Effect.Effect<void> = Effect.void,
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
                ? { name, state: "added", waits: true }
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
              Effect.andThen(ended?.waits === true ? added : Effect.void),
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
    /** The cards whose conversation is still to hear, of server `name` where one is given. */
    waiting,
    /** Card `proposal`'s conversation was told, or nobody can be. */
    heard,
    /** Server `name` was removed: no card waits on it any more. */
    removed: (name: string) => Effect.forEach(waiting(name), heard, { discard: true }),
    /** Whether a restart cut an add whose end is not kept yet. */
    cut: () =>
      [...kept].some(([proposal, add]) => add.state === "adding" && !running.has(proposal)),
    /** Keeps how each add a restart cut ended, over the servers set up now; answers the cards added. */
    settleCut: (servers: ReadonlyArray<{ readonly name: string }>) =>
      Effect.gen(function* () {
        const added: Array<string> = [];
        for (const [proposal, { name, state }] of [...kept]) {
          if (state !== "adding" || running.has(proposal)) continue;
          const there = servers.some((server) => server.name === name);
          if (there) added.push(proposal);
          yield* keep(
            proposal,
            there ? { name, state: "added", waits: true } : { name, state: "failed", message: CUT },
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

export type McpAdds = Effect.Success<ReturnType<typeof makeMcpAdds>>;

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
