import { expect, it } from "vite-plus/test";

import { extractTerminalLinks, resolveTerminalLinkTarget } from "./terminal-links";

const linkTexts = (line: string) => extractTerminalLinks(line).map((match) => match.text);

// witness: apps/web/src/terminal-links.ts | const BARE_CHAR = String.raw`[\p{L}\p{M}\p{N}._$@+-]`; → const BARE_CHAR = String.raw`[\p{L}\p{M}\p{N}._$+-]`;
it("RP-TERMLINK-FOLDERS: A terminal path through a scoped package, a route folder or a non-Latin folder, or right after a diff's `+` or a log's `[ERROR]`, links as the whole path; breaks: the Files tab opens `/@types/node/index.d.ts` for `node_modules/@types/node/index.d.ts`", () => {
  expect(linkTexts("node_modules/@types/node/index.d.ts:12:3")).toEqual([
    "node_modules/@types/node/index.d.ts:12:3",
  ]);
  expect(linkTexts("node_modules/.pnpm/@scope+pkg@1.2.3/node_modules/@scope/pkg/a.js")).toEqual([
    "node_modules/.pnpm/@scope+pkg@1.2.3/node_modules/@scope/pkg/a.js",
  ]);
  expect(linkTexts("app/(marketing)/[slug]/page.tsx")).toEqual(["app/(marketing)/[slug]/page.tsx"]);
  expect(linkTexts("src/文档/a.ts")).toEqual(["src/文档/a.ts"]);
  expect(linkTexts("+node_modules/.cache")).toEqual(["node_modules/.cache"]);
  expect(linkTexts("CODEOWNERS +/apps/web/ @team")).toEqual(["/apps/web/"]);
  expect(linkTexts("[ERROR]/var/log/x.log")).toEqual(["/var/log/x.log"]);
});

// witness: apps/web/src/terminal-links.ts | [...line.matchAll(REQUEST_ROUTE_PATTERN), ...schemes], → [...schemes],
it("RP-TERMLINK-ROUTES: An HTTP request's target, a glob and the tail of a non-web URL in a terminal are no file links; breaks: `GET /api/users/42` opens a file named `/api/users/42`", () => {
  expect(extractTerminalLinks("GET /api/users/42 200 12ms")).toEqual([]);
  expect(extractTerminalLinks("GET /api/users?id=1 200 12ms")).toEqual([]);
  expect(extractTerminalLinks("connecting to redis://cache:6379/0")).toEqual([]);
  expect(extractTerminalLinks("eslint 'src/**/a.ts' /app/**/b.ts /app/c?.log")).toEqual([]);
  expect(extractTerminalLinks("**/node_modules")).toEqual([]);
  expect(extractTerminalLinks("ignore: **/dist/a.js")).toEqual([]);
  expect(linkTexts("see **/app/src/a.ts** and *src/b.ts:3:1*")).toEqual([
    "/app/src/a.ts",
    "src/b.ts:3:1",
  ]);
  expect(linkTexts("(**/app/a.ts**).")).toEqual(["/app/a.ts"]);
});

// witness: apps/web/src/terminal-links.ts | schemes.filter((scheme) => /^file:\/\//iu.test(scheme[0])), → schemes.filter((scheme) => /^file:\/\/\//iu.test(scheme[0])),
it("RP-TERMLINK-FILEURL: A `file://` URL printed in a terminal opens only a file of this Mate; breaks: `file://appdev/etc/hosts` opens this Mate's `/appdev/etc/hosts`", () => {
  const [remote] = extractTerminalLinks("see file://appdev/etc/hosts");
  expect(remote && resolveTerminalLinkTarget(remote.text, "/var/www", "mate")).toBeNull();
  const [local] = extractTerminalLinks("    at file:///var/www/a.mjs:12:3");
  expect(local && resolveTerminalLinkTarget(local.text, "/var/www", "mate")).toBe(
    "/var/www/a.mjs:12:3",
  );
});

// witness: apps/web/src/terminal-links.ts | const POSITION_BEFORE_TEXT_PATTERN = /^.+?(?::\d+){1,2}(?=:\D)/u; → const POSITION_BEFORE_TEXT_PATTERN = /^.+?(?::\d+){1,2}(?=:\d)/u;
it("RP-TERMLINK-LINE: A file position a tool prints around a path opens that file at that line; breaks: grep's `./a.js:12:function` opens a file named `a.js:12:function`", () => {
  expect(linkTexts("./src/a.js:12:function load() {")).toEqual(["./src/a.js:12"]);
  expect(linkTexts("/app/models/user.rb:12:in `save'")).toEqual(["/app/models/user.rb:12"]);
  expect(linkTexts("#0 /var/www/app/Kernel.php(12): App\\Http\\Kernel->handle()")).toEqual([
    "/var/www/app/Kernel.php:12",
  ]);
  expect(linkTexts("PHP Parse error: syntax error in /var/www/a.php on line 3")).toEqual([
    "/var/www/a.php:3",
  ]);
  expect(linkTexts('  File "/app/main.py", line 12, in <module>')).toEqual(["/app/main.py:12"]);
  expect(linkTexts("ERROR in ./src/a.js 5:0-30")).toEqual(["./src/a.js:5"]);
});
