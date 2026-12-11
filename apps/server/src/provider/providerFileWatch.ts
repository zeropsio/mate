/**
 * The files whose change can move an agent's status without the app seeing it: the agent's
 * sign-in file (a `claude auth login` or `codex login` run in a terminal) and its binary (an
 * install or an update made by hand). Their directories are watched, never the files read.
 *
 * @module provider/providerFileWatch
 */
import { HostProcessPlatform } from "@t3tools/shared/hostProcess";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";

/** Writes of one login or install land within this window; they ask one probe. */
const SETTLE = Duration.millis(1_000);

/** Where a binary named in settings can be: the path itself, or that name in each PATH directory. */
export const binaryFiles = (
  binaryPath: string,
  environment: NodeJS.ProcessEnv,
  path: Path.Path,
  platform: NodeJS.Platform,
): ReadonlyArray<string> => {
  const command = binaryPath.trim();
  if (command.length === 0) return [];
  if (command.includes(path.sep) || command.includes("/")) return [path.resolve(command)];
  const directories = (environment.PATH ?? "")
    .split(platform === "win32" ? ";" : ":")
    .filter((dir) => dir.length > 0);
  return [...new Set(directories)].map((dir) => path.join(path.resolve(dir), command));
};

/**
 * One element whenever a watched file is created, written, replaced or removed, a burst read as
 * one. A directory that does not exist yet, or cannot be watched, is left out.
 */
export const watchProviderFiles = Effect.fn("watchProviderFiles")(function* (input: {
  readonly binaryPath: string;
  readonly environment: NodeJS.ProcessEnv;
  readonly credentialFiles: (path: Path.Path, platform: NodeJS.Platform) => ReadonlyArray<string>;
}): Effect.fn.Return<Stream.Stream<void>, never, FileSystem.FileSystem | Path.Path> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const platform = yield* HostProcessPlatform;
  const files = [
    ...input.credentialFiles(path, platform),
    ...binaryFiles(input.binaryPath, input.environment, path, platform),
  ];
  const namesByDirectory = new Map<string, Set<string>>();
  for (const file of files) {
    const directory = path.dirname(file);
    const names = namesByDirectory.get(directory) ?? new Set<string>();
    names.add(path.basename(file));
    namesByDirectory.set(directory, names);
  }
  const watches = [...namesByDirectory].map(([directory, names]) =>
    fileSystem.watch(directory).pipe(
      Stream.filter((event) => names.has(path.basename(event.path))),
      Stream.ignore,
    ),
  );
  return Stream.mergeAll(watches, { concurrency: "unbounded" }).pipe(
    Stream.debounce(SETTLE),
    Stream.as(undefined),
  );
});
