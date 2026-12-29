/**
 * CrewHome - a Mate's crew homes on the zcp container (`@t3tools/shared/crewHome`
 * holds their format).
 *
 * **A Mate has several crews**, each in its own directory
 * `<ServerConfig.cwd>/.mate/crew/<crew>/`, its id fixed for good: it names the
 * crew's engine owner (`crew/<crew>`) and each of its copies. A crew is there
 * while its directory is; Remove crew deletes it, and its id is never given
 * again (`nextCrewId`). The crewmates themselves are
 * one Mate-level file, `.mate/crew/crewmates.yaml`, beside the homes: each
 * crew's read carries it, and a crew's write merges the records it names into
 * it, so a crewmate seated in two crews is one record. A crewmate no crew
 * seats any more leaves it (`prune`), after a crewmate or a crew is removed.
 *
 * Only the crew files are read or written (`crew.yaml`, `brief.md`,
 * `jobs/<handle>.md`, `crewmates.yaml`); a write is refused, with nothing
 * written, when the home it would leave does not parse (`parseCrewHome`).
 * Nothing here applies anything: Apply and the save commands read the home when
 * they run.
 *
 * @module CrewHome
 */
import {
  CREW_FILE_PATH_PATTERN,
  CREW_ID_PATTERN,
  CrewCommandError,
  FIRST_CREW_ID,
  type CrewRefusalReason,
} from "@t3tools/contracts";
import {
  CREWMATES_FILE,
  crewHomeDir,
  crewsDir,
  crewmatesIssues,
  mergeCrewmates,
  parseCrewHome,
  seatedCrewmates,
  type CrewDefinitionIssue,
  type CrewHomeFile,
  type CrewHomeParse,
} from "@t3tools/shared/crewHome";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import { writeFileStringAtomically } from "../../atomicWrite.ts";
import { ServerConfig } from "../../config.ts";

const JOBS_DIRECTORY = "jobs";

/** The refusal a definition's issues make: the first issue with a reason of its own names it. */
export const refusalOf = (issues: ReadonlyArray<CrewDefinitionIssue>): CrewCommandError => {
  const reasonOf = (issue: CrewDefinitionIssue): CrewRefusalReason | undefined =>
    issue.code === "handle-duplicate"
      ? "handle-taken"
      : issue.code === "database-undeclared"
        ? "database-undeclared"
        : undefined;
  const named = issues.map(reasonOf).find((reason) => reason !== undefined);
  return new CrewCommandError({
    reason: named ?? "invalid-definition",
    detail: issues.map((issue) => `${issue.path}: ${issue.message}`).join("\n"),
  });
};

/**
 * The id a new crew is written under: the first crew's `main`, else the first `crew<n>` from 2 the
 * Mate never used. `used` holds every crew's id with a home or a record in the engine, so a removed
 * crew's id, whose record stays, is never given again. Never shown: a crew is named by its name.
 */
export const nextCrewId = (used: ReadonlySet<string>): string => {
  if (!used.has(FIRST_CREW_ID)) return FIRST_CREW_ID;
  for (let count = 2; ; count += 1) {
    const id = `crew${count}`;
    if (!used.has(id)) return id;
  }
};

export interface CrewHomeService {
  /** The Mate's crews: each directory under `.mate/crew/` named as a crew id. */
  readonly list: Effect.Effect<ReadonlyArray<string>, CrewCommandError>;
  /** Every file of the crew present, by path, the Mate's `crewmates.yaml` among them. */
  readonly read: (crew: string) => Effect.Effect<ReadonlyArray<CrewHomeFile>, CrewCommandError>;
  /** Writes `files` over the crew's home, unless the home they leave does not parse. */
  readonly write: (
    crew: string,
    files: ReadonlyArray<CrewHomeFile>,
  ) => Effect.Effect<void, CrewCommandError>;
  /** The crew's home as it is on disk, parsed. */
  readonly load: (crew: string) => Effect.Effect<CrewHomeParse, CrewCommandError>;
  /** Deletes the crew's home; its crewmates stay in `crewmates.yaml` for the other crews. */
  readonly remove: (crew: string) => Effect.Effect<void, CrewCommandError>;
  /**
   * Drops from `crewmates.yaml` every crewmate no crew seats (`seatedCrewmates`), and says whom.
   * Nothing goes while a crew's home does not parse: who sits there cannot be told.
   */
  readonly prune: Effect.Effect<ReadonlyArray<string>, CrewCommandError>;
}

export class CrewHome extends Context.Service<CrewHome, CrewHomeService>()(
  "t3/zerops/crew/CrewHome",
) {}

/**
 * A crew's files as a write of `files` over `current` leaves them: `crewmates.yaml` is the Mate's,
 * so its incoming records join the ones it holds; every other file is replaced.
 */
export const homeWritten = (
  current: ReadonlyArray<CrewHomeFile>,
  files: ReadonlyArray<CrewHomeFile>,
): ReadonlyArray<CrewHomeFile> => {
  const standing = new Map(current.map((file) => [file.path, file.content]));
  for (const file of files)
    standing.set(
      file.path,
      file.path === CREWMATES_FILE
        ? mergeCrewmates(standing.get(file.path), file.content)
        : file.content,
    );
  return [...standing].map(([path, content]) => ({ path, content }));
};

export const make = Effect.gen(function* () {
  const config = yield* ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = crewsDir(config.cwd);
  const crewmatesPath = path.join(root, CREWMATES_FILE);

  const io = (operation: string) => (cause: unknown) =>
    new CrewCommandError({
      reason: "io",
      detail: `Could not ${operation} the crew home: ${cause instanceof Error ? cause.message : String(cause)}`,
    });

  const fileAt = (target: string, relative: string) =>
    Effect.gen(function* () {
      if (!(yield* fs.exists(target))) return [];
      return [{ path: relative, content: yield* fs.readFileString(target) }];
    });

  const list: CrewHomeService["list"] = Effect.gen(function* () {
    if (!(yield* fs.exists(root))) return [];
    const entries = yield* fs.readDirectory(root);
    const crews: string[] = [];
    for (const entry of entries.toSorted()) {
      if (!CREW_ID_PATTERN.test(entry)) continue;
      const info = yield* fs.stat(path.join(root, entry));
      if (info.type === "Directory") crews.push(entry);
    }
    return crews;
  }).pipe(Effect.mapError(io("list")));

  const read: CrewHomeService["read"] = (crew) =>
    Effect.gen(function* () {
      const directory = crewHomeDir(config.cwd, crew);
      const jobsDirectory = path.join(directory, JOBS_DIRECTORY);
      const jobs = (yield* fs.exists(jobsDirectory))
        ? (yield* fs.readDirectory(jobsDirectory))
            .map((entry) => `${JOBS_DIRECTORY}/${entry}`)
            .filter((relative) => CREW_FILE_PATH_PATTERN.test(relative))
        : [];
      const own = (yield* Effect.forEach(["crew.yaml", "brief.md", ...jobs], (relative) =>
        fileAt(path.join(directory, relative), relative),
      )).flat();
      return [...own, ...(yield* fileAt(crewmatesPath, CREWMATES_FILE))].toSorted((a, b) =>
        a.path.localeCompare(b.path),
      );
    }).pipe(Effect.mapError(io("read")));

  const load: CrewHomeService["load"] = (crew) =>
    Effect.map(read(crew), (files) => parseCrewHome(crew, files));

  const writeAt = (filePath: string, contents: string) =>
    writeFileStringAtomically({
      filePath,
      contents,
      mode: 0o666,
      directoryMode: 0o777,
      replaceSymlink: true,
    }).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provideService(Path.Path, path),
      Effect.mapError(io("write")),
    );

  const write: CrewHomeService["write"] = (crew, files) =>
    Effect.gen(function* () {
      if (!CREW_ID_PATTERN.test(crew)) {
        return yield* new CrewCommandError({
          reason: "invalid-definition",
          detail: `${crew}: a crew id is 1–12 lowercase letters or digits`,
        });
      }
      const current = yield* read(crew);
      const crewmates = files.find((file) => file.path === CREWMATES_FILE);
      const standing = current.find((file) => file.path === CREWMATES_FILE)?.content;
      // Other crews' crewmates are in it too: text that does not read is not written over.
      const unread = crewmates === undefined ? [] : crewmatesIssues(standing);
      if (unread.length > 0) return yield* refusalOf(unread);
      const own = files.filter((file) => file.path !== CREWMATES_FILE);
      const parsed = parseCrewHome(crew, homeWritten(current, files));
      if (parsed.issues.length > 0) return yield* refusalOf(parsed.issues);
      if (crewmates !== undefined)
        yield* writeAt(crewmatesPath, mergeCrewmates(standing, crewmates.content));
      const directory = crewHomeDir(config.cwd, crew);
      yield* Effect.forEach(own, (file) => writeAt(path.join(directory, file.path), file.content));
    });

  const remove: CrewHomeService["remove"] = (crew) =>
    fs
      .remove(crewHomeDir(config.cwd, crew), { recursive: true, force: true })
      .pipe(Effect.mapError(io("remove")));

  const prune: CrewHomeService["prune"] = Effect.gen(function* () {
    const seated = new Set<string>();
    for (const crew of yield* list) {
      const parsed = yield* load(crew);
      if (parsed.definition === undefined) return [];
      for (const member of parsed.definition.members) seated.add(member.handle);
    }
    const current = (yield* fileAt(crewmatesPath, CREWMATES_FILE).pipe(
      Effect.mapError(io("read")),
    ))[0]?.content;
    const kept = seatedCrewmates(current, seated);
    if (kept === undefined) return [];
    yield* writeAt(crewmatesPath, kept.text);
    return kept.dropped;
  });

  return CrewHome.of({ list, read, write, load, remove, prune });
});

export const layer = Layer.effect(CrewHome, make);
