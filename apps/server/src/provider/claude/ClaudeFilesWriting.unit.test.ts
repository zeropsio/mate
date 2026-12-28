import { expect, it } from "@effect/vitest";

import { filesSoFar } from "./ClaudeFilesWriting.ts";

// witness: apps/server/src/provider/claude/ClaudeFilesWriting.ts | return content === null ? [] : [{ path: path.text, cwd: null, ...content }]; → return content === null || !content.done ? [] : [{ path: path.text, cwd: null, ...content }];
it("PV-FIRSTLETTERS: The pages a Claude call writes are known while its input streams: a Write's path once its name is whole, before the rest of its content, and each heredoc of a command into a file from its opening line, the files after it as they begin; breaks: a page takes 23 s of Writing a command and its design opens only when the page is finished", () => {
  const write = `{"file_path":"/var/www/app-designs/design/old-pier/home.html","content":"<!doctype html>\\n<body><h1>Old`;
  expect(filesSoFar("Write", write).map(({ path, done }) => ({ path, done }))).toEqual([
    { path: "/var/www/app-designs/design/old-pier/home.html", done: false },
  ]);
  expect(filesSoFar("Write", `{"file_path":"/var/www/app-designs/design/old-pi`)).toEqual([]);
  const command = [
    "cd /var/www/app-designs/design/old-pier && cat > theme.css <<'CSS'",
    ":root { --sea: #0369a1; }",
    "CSS",
    "cat > home.html <<'HTML'",
    "<!doctype html>",
    "<body><header>Old",
  ].join("\\n");
  expect(
    filesSoFar("Bash", `{"command":"${command}`).map(({ path, cwd, done }) => ({
      path,
      cwd,
      done,
    })),
  ).toEqual([
    { path: "theme.css", cwd: "/var/www/app-designs/design/old-pier", done: true },
    { path: "home.html", cwd: "/var/www/app-designs/design/old-pier", done: false },
  ]);
});
