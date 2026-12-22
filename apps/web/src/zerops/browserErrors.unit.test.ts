import type { BrowserError } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { BROWSER_ERRORS_PER_TAB, browserErrorOf, makeBrowserErrorTeller } from "./browserErrors";

const origin = "https://mate.example";
const page = { origin, routeId: "/_chat/mate/$projectId" };

function thrown(name: string, message: string, stack: string): Error {
  const error = new Error(message);
  error.name = name;
  error.stack = stack;
  return error;
}

// witness: apps/web/src/zerops/browserErrors.ts | return opensWithMessage ? stack.slice(at + error.message.length) : stack; → return stack;
it("CDS-ERROR-PRIVATE: An error is told by its name, up to four places in our own files and its route's pattern, in Chrome's and Safari's stacks alike; breaks: a message, which can quote what a person wrote, reaches HQ's log", () => {
  const message = "Jana wrote\n    at secret (https://mate.example/assets/jana-novak.js:1:2)";
  const chrome = thrown(
    "TypeError",
    message,
    `TypeError: ${message}
    at draw (https://mate.example/assets/_chat.mate.%24projectId-Cv0.js:12:204)
    at https://mate.example/assets/index-Cv0REFxQ.js:1:9?x
    at async run (https://mate.example/assets/index-Cv0REFxQ.js?t=1:3:40)
    at chrome-extension://abc/content.js:1:1
    at https://mate.example/mate/jana-novak:5:6`,
  );
  expect(browserErrorOf("render", chrome, page)).toEqual({
    source: "render",
    name: "TypeError",
    place: "_chat.mate.$projectId-Cv0.js:12:204 index-Cv0REFxQ.js:3:40",
    route: "/_chat/mate/$projectId",
  });
  const safari = thrown(
    "a name with words",
    "draw",
    "draw@https://mate.example/assets/a.js:1:2\n@https://mate.example/assets/b.js:3:4\n[native code]",
  );
  expect(browserErrorOf("uncaught", safari, { origin, routeId: "__root__" })).toEqual({
    source: "uncaught",
    name: "Error",
    place: "a.js:1:2 b.js:3:4",
    route: "/",
  });
});

// witness: apps/web/src/zerops/browserErrors.ts | url.origin === origin && →
it("CDS-ERROR-OURS: An error with no place in our own files is not told, nor is our own cancelled work; a thrown value that is no error is told by where the browser says it was thrown; breaks: extensions and dropped networks fill the log, or a thrown word is lost", () => {
  const foreign = thrown("Error", "x", "Error: x\n    at chrome-extension://abc/content.js:1:1");
  const other = thrown("Error", "x", "Error: x\n    at f (https://cdn.example/a.js:1:1)");
  const ours = "\n    at f (https://mate.example/assets/a.js:1:1)";
  for (const error of [foreign, other, thrown("AbortError", "x", `AbortError: x${ours}`), "words"])
    expect(browserErrorOf("rejection", error, page)).toBeNull();
  expect(browserErrorOf("render", foreign, { ...page, componentStack: ours })?.place).toBe(
    "a.js:1:1",
  );
  const thrownAt = { address: "https://mate.example/assets/a.js", line: 7, column: 8 };
  expect(browserErrorOf("uncaught", "Jana's words", { ...page, thrownAt })).toEqual({
    source: "uncaught",
    name: "Error",
    place: "a.js:7:8",
    route: "/_chat/mate/$projectId",
  });
});

// witness: apps/web/src/zerops/browserErrors.ts | causes.findLast( → causes.find(
it("CDS-ERROR-CAUSE: An error that wraps another is told as the innermost one with a place in our files; breaks: a draw React repeats is told as React's own error, at places inside React", () => {
  const ours = thrown(
    "RangeError",
    "x",
    "RangeError: x\n    at f (https://mate.example/assets/a.js:1:1)",
  );
  const react = thrown(
    "Error",
    "y",
    "Error: y\n    at g (https://mate.example/assets/index.js:9:9)",
  );
  react.cause = ours;
  expect(browserErrorOf("uncaught", react, page)).toMatchObject({
    name: "RangeError",
    place: "a.js:1:1",
  });
  ours.cause = thrown(
    "TypeError",
    "z",
    "TypeError: z\n    at chrome-extension://abc/content.js:1:1",
  );
  expect(browserErrorOf("uncaught", react, page)).toMatchObject({
    name: "RangeError",
    place: "a.js:1:1",
  });
  ours.cause = thrown("AbortError", "z", "");
  expect(browserErrorOf("uncaught", react, page)).toBeNull();
});

// witness: apps/web/src/zerops/browserErrors.ts | if (told.size >= BROWSER_ERRORS_PER_TAB || told.has(keyOf(error))) return; →
it("CDS-ERROR-ONCE: Each error is told once per tab and build, a few at most, a reload included; one met before HQ answers waits for it; breaks: a page failing in a loop spends the person's allowance, or an error while the page opens is lost", () => {
  const sent: string[] = [];
  const kept = new Map<string, string>();
  const open = (build: string) =>
    makeBrowserErrorTeller({
      build,
      storage: () => ({
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, value) => void kept.set(key, value),
      }),
      send: (orgId, error) => void sent.push(`${orgId} ${error.place}`),
    });
  const at = (line: number): BrowserError => ({
    source: "uncaught",
    name: "TypeError",
    place: `a.js:${line}:1`,
    route: "/",
  });
  const first = open("build-1");
  first.tell(at(1));
  first.tell(at(1));
  expect(sent).toEqual([]);
  first.answers("org-1");
  first.tell(at(1));
  first.tell(at(2));
  expect(sent).toEqual(["org-1 a.js:1:1", "org-1 a.js:2:1"]);

  const reloaded = open("build-1");
  reloaded.answers("org-1");
  for (let line = 1; line < 20; line += 1) reloaded.tell(at(line));
  expect(sent).toHaveLength(BROWSER_ERRORS_PER_TAB);

  const released = open("build-2");
  released.answers("org-1");
  released.tell(at(1));
  expect(sent).toHaveLength(BROWSER_ERRORS_PER_TAB + 1);

  const forgetful = makeBrowserErrorTeller({
    build: "build-1",
    storage: () => {
      throw new Error("no storage");
    },
    send: (orgId, error) => void sent.push(`${orgId} ${error.place}`),
  });
  forgetful.answers("org-1");
  forgetful.tell(at(30));
  forgetful.tell(at(30));
  expect(sent).toHaveLength(BROWSER_ERRORS_PER_TAB + 2);
});
