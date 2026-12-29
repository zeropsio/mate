// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off globalTimers:off cryptoRandomUUID:off
/**
 * The Mate server's part in `entries.ts`: it follows who comes in also while no computer is
 * connected, says its own doors (its terminal, HQ's command), and keeps what HQ has not confirmed.
 *
 * PROTOTYPE (z3 b23): one per process, kept in this module.
 *
 * @module computer/entriesHere
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";

import { ask, openLink } from "./client.ts";
import {
  addressesKept,
  isOwnKeyAddress,
  entriesKept,
  type Entry,
  type EntryWay,
  keepEntries,
  keepUntold,
  noteEntry,
  untoldEntries,
  watchEntries,
} from "./entries.ts";
import type { ComputerPaths } from "./record.ts";

const LOOK_MS = 50;
const HOLDS_MS = 3_000;
let here: ComputerPaths | undefined;

const note = (paths: ComputerPaths, entry: Entry) => {
  const noted = noteEntry(paths, entry);
  // One visit is one delivery, whichever of the two watchers noted it first.
  const untold = untoldEntries(paths);
  if (noted.at === told || Object.values(untold).some(({ at }) => at === noted.at)) return;
  told = noted.at;
  keepUntold(paths, { ...untold, [NodeCrypto.randomUUID()]: { ...noted, person: entry.person } });
};
let told = 0;

/** Follows who comes to this Mate's server for as long as it runs. */
export const startEntries = (paths: ComputerPaths): void => {
  if (here !== undefined) return;
  here = paths;
  keepEntries(paths, { ...entriesKept(paths), open: 0 });
  const watch = (): void => {
    const again = (words: unknown) => {
      console.warn("[entries] not heard, again in 5 s", String(words));
      setTimeout(watch, 5_000).unref();
    };
    watchEntries({
      everyMs: LOOK_MS,
      computers: () => addressesKept(paths),
      onlyComputers: (address) => isOwnKeyAddress(paths, address),
      waitsForAny: true,
      entered: (entry) => {
        console.info("[entries]", JSON.stringify(entry));
        note(paths, entry);
      },
      deaf: again,
    }).then(() => console.info("[entries] followed"), again);
  };
  watch();
};

/** One of the Mate's own doors opens: resolves once no computer can be reached from here. */
export const enteredHere = async (way: EntryWay, person?: string): Promise<void> => {
  const paths = here;
  if (paths === undefined) return;
  note(paths, { at: Date.now(), way, person });
  let names: ReadonlyArray<string> = [];
  try {
    names = NodeFS.readdirSync(paths.dir);
  } catch {}
  await Promise.all(
    names
      .filter((name) => name.endsWith(".sock"))
      .map(async (name) => {
        const session = await openLink(`${paths.dir}/${name}`).catch(() => undefined);
        if (session === undefined) return;
        try {
          await Promise.race([
            ask(session, "POST", `/entered/${way}`),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error("A connected computer did not close.")), HOLDS_MS),
            ),
          ]);
        } catch (error) {
          // It closed already, by its own watcher.
          if (NodeFS.existsSync(`${paths.dir}/${name}`)) throw error;
        } finally {
          session.destroy();
        }
      }),
  );
};

const people = new Map<string, string>();
/** Whose each session is that may open a terminal here. */
export const sessionIs = <S extends string>(session: S, person: string | undefined): S => {
  if (person !== undefined) people.set(session, person);
  return session;
};
export const personOf = (session: string): string | undefined => people.get(session);

/** How many of the Mate's own terminals are open. */
export const terminalsOpen = (open: number): void => {
  if (here === undefined) return;
  const kept = entriesKept(here);
  if (kept.open !== open) keepEntries(here, { ...kept, open });
};

export const entriesToTell = (): ReadonlyArray<readonly [string, Entry]> =>
  here === undefined ? [] : Object.entries(untoldEntries(here));
export const entryTold = (delivery: string): void => {
  if (here === undefined) return;
  const { [delivery]: _told, ...rest } = untoldEntries(here);
  keepUntold(here, rest);
};
/** HQ's word on who was in since this server was made: it outlives this Mate's own files. */
export const entryHeard = (at: number | null, way: string | null): void => {
  if (here === undefined) return;
  const kept = entriesKept(here);
  if (at !== null) {
    if (kept.last === undefined || kept.last.at < at) {
      keepEntries(here, { ...kept, last: { at, way: way as EntryWay } });
    }
  } else if (kept.last !== undefined && entriesToTell().length === 0) {
    if (Date.now() - kept.last.at > 60_000) keepEntries(here, { open: kept.open });
  }
};
