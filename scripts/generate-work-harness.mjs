import * as NodeFS from "node:fs";

import work from "../apps/web/src/design/work.states.ts";

const target = new URL("../apps/web/design-work.html", import.meta.url);
const states = work.states.map(({ id, label }) => ({
  id,
  label,
  search: new URLSearchParams({ state: id }).toString(),
}));
const content = states
  .map((state) => `        ${JSON.stringify(state)}`)
  .join(",\n")
  .replaceAll("&", "&amp;")
  .replaceAll("'", "&#39;");
const page = `<!doctype html>
<!-- Generated from work.states.ts by scripts/generate-work-harness.mjs. -->
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Mate — ${work.title} harness</title>
    <meta name="kit-area" content="${work.area}" />
    <meta
      name="kit-states"
      content='[
${content}
      ]'
    />
  </head>
  <body>
    <div id="design"></div>
    <script type="module" src="/src/design/workHarness.tsx"></script>
  </body>
</html>
`;

if (process.argv.includes("--check")) {
  if (NodeFS.readFileSync(target, "utf8") !== page) {
    throw new Error("Work harness metadata is stale. Run node scripts/generate-work-harness.mjs.");
  }
} else {
  NodeFS.writeFileSync(target, page);
}
