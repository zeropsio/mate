import { expect, it } from "vite-plus/test";

import { editedRow, environmentToPublish } from "./providerEnvironment.logic";

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | row.valueRedacted === true; → row.valueRedacted !== undefined;
it("TI-ENV-CLEARED-ROW: A new environment variable row whose value was typed and cleared again does not hold back saving the provider's other variables; breaks: every later edit of the variables is silently not saved", () => {
  expect(
    environmentToPublish([
      { id: "a", name: "API_BASE", value: "https://example.test", sensitive: false },
      { id: "b", name: "", value: "", sensitive: true, valueRedacted: false },
    ]),
  ).toEqual([{ name: "API_BASE", value: "https://example.test", sensitive: false }]);
});

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | return losesHiddenValue ? { ...next, value: "", valueRedacted: false, valueAsked: true } : next; → return next;
it("TI-ENV-RENAMED-SECRET: A stored secret renamed in the editor asks for its value again and saves nothing until it is typed, while a secret left as it is keeps its stored value; breaks: renaming a provider's API key saves it empty and its stored value is deleted", () => {
  const stored = { id: "a", name: "OPENAI_KEY", value: "", sensitive: true, valueRedacted: true };
  const renamed = editedRow(stored, { name: "OPENAI_API_KEY" });
  expect(environmentToPublish([renamed])).toBeNull();
  expect(environmentToPublish([editedRow(stored, { sensitive: false })])).toBeNull();
  expect(environmentToPublish([editedRow(renamed, { value: "sk-new" })])).toEqual([
    { name: "OPENAI_API_KEY", value: "sk-new", sensitive: true, valueRedacted: false },
  ]);
  expect(environmentToPublish([editedRow(stored, { name: "OPENAI_KEY" })])).toEqual([
    { name: "OPENAI_KEY", value: "", sensitive: true, valueRedacted: true },
  ]);
});
