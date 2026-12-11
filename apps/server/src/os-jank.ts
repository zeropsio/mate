import { HostProcessEnvironment, HostProcessPlatform } from "@t3tools/shared/hostProcess";
import {
  listLoginShellCandidates,
  mergePathEntries,
  readPathFromLoginShell,
  readPathFromLoginShellAsync,
  fileLoginPathCache,
  type LoginPathCache,
  readPathFromLaunchctl,
  resolveWindowsEnvironment,
} from "@t3tools/shared/shell";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as NodeOS from "node:os";

function logPathHydrationWarning(message: string, error?: unknown): void {
  process.stderr.write(
    `[server] ${message} ${error instanceof Error ? error.message : (error ?? "")}\n`,
  );
}

export interface LoginPathReaders {
  readonly readSync: (shell: string) => string | undefined;
  readonly readAsync: (shell: string) => Promise<string | undefined>;
  readonly readLaunchctl: () => string | undefined;
  readonly cache: LoginPathCache;
}

const nodeLoginPathReaders = (env: NodeJS.ProcessEnv): LoginPathReaders => ({
  readSync: (shell) => readPathFromLoginShell(shell),
  readAsync: readPathFromLoginShellAsync,
  readLaunchctl: () => readPathFromLaunchctl(),
  cache: fileLoginPathCache(env),
});

/**
 * PATH is the login shell's entries before the inherited ones. A start with a kept reading uses it at
 * once and reads the shell again beside the start (an interactive login shell takes from 0.3 to 2 s
 * of CPU on a one-core Mate); a changed reading replaces PATH and the kept one when it arrives. Only
 * a start with nothing kept waits for the shell. The promise settles when the second reading is in.
 */
export function hydratePosixPath(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  readers: LoginPathReaders = nodeLoginPathReaders(env),
): Promise<void> {
  const inherited = env.PATH;
  const apply = (shellPath: string | undefined) => {
    const mergedPath = mergePathEntries(shellPath, inherited, platform);
    if (mergedPath) env.PATH = mergedPath;
  };
  const shells = listLoginShellCandidates(platform, env.SHELL);
  const kept = readers.cache.read();
  if (kept !== undefined && shells.includes(kept.shell)) {
    apply(kept.path);
    return readers.readAsync(kept.shell).then(
      (shellPath) => {
        if (shellPath === undefined || shellPath === kept.path) return;
        apply(shellPath);
        readers.cache.write({ shell: kept.shell, path: shellPath });
      },
      (error) =>
        logPathHydrationWarning(`Failed to read PATH from login shell ${kept.shell}.`, error),
    );
  }

  for (const shell of shells) {
    let shellPath: string | undefined;
    try {
      shellPath = readers.readSync(shell);
    } catch (error) {
      logPathHydrationWarning(`Failed to read PATH from login shell ${shell}.`, error);
    }
    if (shellPath) {
      apply(shellPath);
      readers.cache.write({ shell, path: shellPath });
      return Promise.resolve();
    }
  }

  apply(platform === "darwin" ? readers.readLaunchctl() : undefined);
  return Promise.resolve();
}

export function hydratePosixHome(
  env: NodeJS.ProcessEnv,
  resolveHomeDir = () => NodeOS.userInfo().homedir,
): void {
  if ((env.HOME?.trim() ?? "").length > 0) return;

  const homeDir = resolveHomeDir();
  if (homeDir.length > 0) {
    env.HOME = homeDir;
  }
}

export const fixPath = Effect.fn("fixPath")(function* (): Effect.fn.Return<
  void,
  never,
  FileSystem.FileSystem | Path.Path
> {
  const platform = yield* HostProcessPlatform;
  const env = yield* HostProcessEnvironment;

  if (platform === "win32") {
    const repairedEnvironment = yield* resolveWindowsEnvironment(env).pipe(
      Effect.catchDefect((defect) =>
        Effect.sync(() => {
          logPathHydrationWarning("Failed to hydrate PATH from the user environment.", defect);
          return {} as Partial<NodeJS.ProcessEnv>;
        }),
      ),
    );
    for (const [key, value] of Object.entries(repairedEnvironment)) {
      if (value !== undefined) {
        env[key] = value;
      }
    }
    return;
  }

  if (platform !== "darwin" && platform !== "linux") return;

  yield* Effect.sync(() => hydratePosixHome(env)).pipe(
    Effect.catchDefect((defect) =>
      Effect.sync(() => {
        logPathHydrationWarning("Failed to hydrate HOME from the user account.", defect);
      }),
    ),
  );
  yield* Effect.sync(() => void hydratePosixPath(env, platform)).pipe(
    Effect.catchDefect((defect) =>
      Effect.sync(() => {
        logPathHydrationWarning("Failed to hydrate PATH from the user environment.", defect);
      }),
    ),
  );
});

/**
 * The account's home directory. The CLI reads it once into `ServerConfig.homeDir`; the server graph
 * reads only that, so an in-process server never reaches the home of the process hosting it.
 */
export const hostHomeDir = (): string => NodeOS.homedir();

export const expandHomePath = Effect.fn(function* (input: string) {
  const { join } = yield* Path.Path;
  if (input === "~") {
    return hostHomeDir();
  }
  if (input.startsWith("~/") || input.startsWith("~\\")) {
    return join(hostHomeDir(), input.slice(2));
  }
  return input;
});

export const resolveBaseDir = Effect.fn(function* (raw: string | undefined) {
  const { join, resolve } = yield* Path.Path;
  if (!raw || raw.trim().length === 0) {
    return join(hostHomeDir(), ".t3");
  }
  return resolve(yield* expandHomePath(raw.trim()));
});
