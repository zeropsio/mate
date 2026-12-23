import { expect, it } from "vite-plus/test";

import {
  STARTUP_SCRIPT_MAX_BYTES,
  startupScriptRefusal,
  type StartupScript,
} from "../../scripts/startupScript";

const MARKDOWN = "/repo/node_modules/.pnpm/micromark@4.0.2/node_modules/micromark/index.js";

const GRAPH: Readonly<Record<string, ReadonlyArray<string>>> = {
  "/repo/src/main.tsx": ["/repo/src/App.tsx", "/repo/src/long.ts"],
  "/repo/src/long.ts": ["/repo/src/Card.tsx"],
  "/repo/src/App.tsx": ["/repo/src/Card.tsx"],
  "/repo/src/Card.tsx": [MARKDOWN],
};

const script = (over: Partial<StartupScript>): StartupScript => ({
  bytes: 1,
  modules: Object.keys(GRAPH),
  entry: "/repo/src/main.tsx",
  importsOf: (id) => GRAPH[id] ?? [],
  ...over,
});

// witness: apps/web/scripts/startupScript.ts | .filter((id) => packages.test(packageOf(id) ?? "")) → .filter(() => false)
it("WL-STARTLIBRARY: The build refuses a start-up script that holds a library no first screen draws with, and prints the imports that brought it in; breaks: one import makes every page load wait for the Markdown reader again", () => {
  const refusal = startupScriptRefusal(
    script({ modules: [...Object.keys(GRAPH), MARKDOWN] }),
    "/repo",
  );
  expect(refusal).toContain("the Markdown reader");
  expect(refusal).toContain(
    "  src/main.tsx\n  > src/App.tsx\n  > src/Card.tsx\n  > node_modules/.pnpm/micromark@",
  );
});

// witness: apps/web/scripts/startupScript.ts | if (script.bytes > STARTUP_SCRIPT_MAX_BYTES) { → if (false) {
it("WL-STARTSIZE: The build refuses a start-up script over its size and lets one of that size through; breaks: the script grows unseen until a phone waits seconds for its first word", () => {
  expect(startupScriptRefusal(script({ bytes: STARTUP_SCRIPT_MAX_BYTES }), "/repo")).toBeNull();
  expect(startupScriptRefusal(script({ bytes: STARTUP_SCRIPT_MAX_BYTES + 1 }), "/repo")).toContain(
    `${STARTUP_SCRIPT_MAX_BYTES + 1} bytes`,
  );
});
