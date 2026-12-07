import { expect, it } from "vite-plus/test";

import { toolGroupAction } from "./presentation.ts";

// witness: packages/client-runtime/src/work-log/presentation.ts | if (resolveWorkEntryToolPresentation(entry)?.icon === "browser") return "browser"; → if (resolveWorkEntryToolPresentation(entry)?.icon === "t3-code") return "browser";
it('WP+1: A preview browser tool call groups as a browser action, under its own label and icon; breaks: browser steps fold into "Used N tools" with a generic glyph', () => {
  expect(
    toolGroupAction({
      label: "Opened a page in the preview browser",
      toolTitle: "mcp__t3-code__preview_open",
      tone: "tool",
      itemType: "mcp_tool_call",
    }),
  ).toBe("browser");
});

// witness: packages/client-runtime/src/work-log/presentation.ts | entry.toolTitle?.trim().toLowerCase() === "read file") → entry.toolTitle === "Read File")
it('WP+2: A dynamic tool titled "Read File" groups as a file read whatever its letter case; breaks: a provider\'s read in another case shows as a generic tool instead of a read', () => {
  const read = (toolTitle: string) =>
    toolGroupAction({ label: toolTitle, toolTitle, tone: "tool", itemType: "dynamic_tool_call" });
  expect([read("Read File"), read("read file"), read(" READ FILE ")]).toEqual([
    "read",
    "read",
    "read",
  ]);
});
