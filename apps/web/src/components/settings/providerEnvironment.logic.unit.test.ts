import { expect, it } from "vite-plus/test";

import {
  editedRow,
  environmentToPublish,
  rowsAfterSave,
  rowsAfterSettings,
} from "./providerEnvironment.logic";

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

const key = { name: "API_KEY", value: "", sensitive: true, valueRedacted: true };
const region = { name: "REGION", value: "eu", sensitive: false };

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | const saved = rowOf(asStored(row), row.id); → const saved = row;
it("TI-ENVLETGO: A secret's value leaves its row once saved, but not one typed over it meanwhile; breaks: the next edit of another variable sends the old value again over a key someone stored since", () => {
  const typed = editedRow({ id: "a", ...key }, { value: "mine" });
  const plain = { id: "b", ...region };
  const sent = environmentToPublish([typed, plain])!;
  expect(rowsAfterSave([typed, plain], sent)).toEqual([{ id: "a", ...key }, plain]);
  const toggled = editedRow(editedRow({ id: "a", ...key }, { sensitive: false }), {
    sensitive: true,
  });
  const retyped = editedRow(toggled, { value: "mine" });
  const after = rowsAfterSave([retyped, plain], environmentToPublish([retyped, plain])!);
  expect(environmentToPublish(after)).toEqual([key, region]);
  expect(rowsAfterSave([typed, plain], sent, ["API_KEY"])).toEqual([plain]);
  const later = editedRow(typed, { value: "mine too" });
  expect(rowsAfterSave([later, plain], sent)).toEqual([later, plain]);
});

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | if (!unfinished) return storedRows(stored, rows); → return storedRows(stored, rows);
it("TI-ENVDRAFT: While a row is unfinished, settings changed elsewhere reach the other rows and leave what the person typed; breaks: a key typed beside a duplicate name vanishes without a word", () => {
  const typed = editedRow({ id: "a", ...key }, { value: "mine" });
  const twin = { id: "c", ...region, value: "x" };
  const rows = [typed, { id: "b", ...region }, twin];
  const moved = { ...region, value: "us" };
  const mode = { name: "MODE", value: "1", sensitive: false };
  expect(rowsAfterSettings(rows, [key, region], [key, moved, mode])).toEqual([
    typed,
    { id: "b", ...moved },
    twin,
    { id: expect.any(String), ...mode },
  ]);
  const blank = { id: "d", name: "", value: "", sensitive: true };
  expect(rowsAfterSettings([{ id: "b", ...region }, blank], [region], [])).toEqual([blank]);
  expect(
    rowsAfterSettings(
      [{ id: "a", ...key }, { id: "b", ...region }, blank],
      [region],
      [region, key],
    ).map(({ id }) => id),
  ).toEqual(["a", "b", "d"]);
  expect(rowsAfterSettings([{ id: "b", ...region }], [region], [moved])).toEqual([
    { id: "b", ...moved },
  ]);
});

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | !known.some((before) => sameVariable(asStored(before), asStored(variable))) → !known.some((before) => before.name === variable.name)
it("TI-ENVFILLED: A secret stored elsewhere under the name of a row being renamed here gets a row of its own, while the one the person saved themselves does not come twice; breaks: finishing the rename deletes the key stored in the other tab", () => {
  const blank = { name: "API_KEY", value: "", sensitive: true };
  const renamed = editedRow({ id: "a", ...blank }, { name: "API-KEY" });
  const rows = rowsAfterSettings([renamed], [blank], [key]);
  expect(rows).toEqual([renamed, { id: expect.any(String), ...key }]);
  const named = editedRow(renamed, { name: "NEW_API_KEY" });
  expect(environmentToPublish([named, rows[1]!])).toContainEqual(key);
  expect(environmentToPublish([editedRow(renamed, { name: "API_KEY" }), rows[1]!])).toBeNull();
  const typed = editedRow({ id: "a", ...key }, { value: "mine" });
  const again = editedRow(typed, { name: "API-KEY" });
  const sent = [{ ...blank, value: "mine" }];
  expect(rowsAfterSettings([again], [blank], [key], sent)).toEqual([again]);
});
