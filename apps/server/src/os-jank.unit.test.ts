import { expect, it } from "@effect/vitest";

import { hydratePosixPath, type LoginPathReaders } from "./os-jank.ts";

function readers(kept: { shell: string; path: string } | undefined, shellPath: string) {
  const calls = { sync: 0, async: 0 };
  const written: Array<{ shell: string; path: string }> = [];
  let entry = kept;
  let answer!: (path: string) => void;
  const fresh = new Promise<string>((resolve) => (answer = resolve));
  const value: LoginPathReaders = {
    readSync: () => {
      calls.sync += 1;
      return shellPath;
    },
    readAsync: () => {
      calls.async += 1;
      return fresh;
    },
    readLaunchctl: () => undefined,
    cache: {
      read: () => entry,
      write: (next) => {
        entry = next;
        written.push(next);
      },
    },
  };
  return { value, calls, written, answer: () => answer(shellPath) };
}

// witness: apps/server/src/os-jank.ts | if (kept !== undefined && shells.includes(kept.shell)) { → if (false) {
it("AW-KEPTPATH: A start with a kept login-shell PATH uses it without starting the shell, and the server's second reading takes a changed PATH when it arrives", async () => {
  const env: NodeJS.ProcessEnv = { SHELL: "/bin/zsh", PATH: "/usr/bin:/bin" };
  const shell = readers(
    { shell: "/bin/zsh", path: "/home/a/.old/bin:/usr/bin" },
    "/home/a/.grok/bin:/usr/bin",
  );

  const reread = hydratePosixPath(env, "linux", shell.value);

  expect(shell.calls).toEqual({ sync: 0, async: 0 });
  expect(env.PATH).toBe("/home/a/.old/bin:/usr/bin:/bin");
  const second = reread?.();
  shell.answer();
  await second;
  expect(env.PATH).toBe("/home/a/.grok/bin:/usr/bin:/bin");
  expect(shell.written).toEqual([{ shell: "/bin/zsh", path: "/home/a/.grok/bin:/usr/bin" }]);
});

// witness: apps/server/src/os-jank.ts | readers.cache.write({ shell, path: shellPath }); → ;
it("AW-FIRSTPATH: A start with nothing kept waits for the login shell once and keeps its PATH for the next start", async () => {
  const env: NodeJS.ProcessEnv = { SHELL: "/bin/zsh", PATH: "/usr/bin:/bin" };
  const shell = readers(undefined, "/home/a/.grok/bin:/usr/bin");

  hydratePosixPath(env, "linux", shell.value);

  expect(shell.calls).toEqual({ sync: 1, async: 0 });
  expect(env.PATH).toBe("/home/a/.grok/bin:/usr/bin:/bin");
  expect(shell.written).toEqual([{ shell: "/bin/zsh", path: "/home/a/.grok/bin:/usr/bin" }]);
});
