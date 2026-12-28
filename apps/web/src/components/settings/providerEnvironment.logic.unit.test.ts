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

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | row.valueRedacted !== true && row.secret === undefined && !asksValue(row), → row.valueRedacted !== true && !asksValue(row),
it("TI-ENV-RENAMED-SECRET: A stored secret renamed or made plain in the editor asks for its value again, and none of its edits is saved with the plain variables; breaks: renaming a provider's API key saves it empty and its stored value is deleted", () => {
  const stored = { id: "a", name: "OPENAI_KEY", value: "", sensitive: true, valueRedacted: true };
  const renamed = editedRow(stored, { name: "OPENAI_API_KEY" });
  const plain = editedRow(stored, { sensitive: false });
  for (const row of [renamed, plain]) {
    expect(row).toMatchObject({ value: "", valueAsked: true, secret: "OPENAI_KEY" });
  }
  expect(editedRow(stored, { name: "OPENAI_KEY" })).toEqual(stored);
  for (const row of [stored, renamed, plain, editedRow(renamed, { value: "sk-new" })]) {
    expect(environmentToPublish([row])).toEqual([]);
  }
});

const key = { name: "API_KEY", value: "", sensitive: true, valueRedacted: true };
const region = { name: "REGION", value: "eu", sensitive: false };

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | if (row === saved || row.valueRedacted === true) return rowOf(variable, row.id); →
it("TI-ENVLETGO: A secret's value leaves its row once saved, but not one typed over it meanwhile, which is then an edit of the saved one; breaks: a later edit sends the old value again over a key someone stored since", () => {
  const typed = editedRow({ id: "a", ...key }, { value: "mine" });
  const plain = { id: "b", ...region };
  expect(rowsAfterSave([typed, plain], [typed])).toEqual([{ id: "a", ...key }, plain]);
  const added = { id: "c", name: "TOKEN", value: "first", sensitive: true };
  const later = editedRow(added, { value: "second" });
  expect(rowsAfterSave([later, plain], [added])).toEqual([{ ...later, secret: "TOKEN" }, plain]);
});

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | if (sameVariables(rows, previous)) return storedRows(stored, rows); → return storedRows(stored, rows);
it("TI-ENVDRAFT: While a row is not saved, settings changed elsewhere reach the other rows and leave what the person typed; breaks: a key typed beside a duplicate name vanishes without a word", () => {
  const typed = editedRow({ id: "a", ...key }, { value: "mine" });
  const twin = { id: "c", ...region, value: "x" };
  const rows = [typed, { id: "b", ...region }, twin];
  const moved = { ...region, value: "us" };
  const mode = { name: "MODE", value: "1", sensitive: false };
  const { secret: _gone, ...asNew } = typed;
  // Removed elsewhere, then stored again: the row typed over the first is not an edit of the second.
  const gone = rowsAfterSettings([typed], [key], []);
  expect(gone).toEqual([asNew]);
  expect(rowsAfterSettings(gone, [], [key])).toEqual([asNew, { id: expect.any(String), ...key }]);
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

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | !previous.some((before) => sameVariable(before, variable)) → !previous.some((before) => before.name === variable.name)
it("TI-ENVFILLED: A secret stored elsewhere under the name of a row being renamed here gets a row of its own; breaks: finishing the rename deletes the key stored in the other tab", () => {
  const blank = { name: "API_KEY", value: "", sensitive: true };
  const renamed = editedRow({ id: "a", ...blank }, { name: "API-KEY" });
  const rows = rowsAfterSettings([renamed], [blank], [key]);
  expect(rows).toEqual([renamed, { id: expect.any(String), ...key }]);
  const named = editedRow(renamed, { name: "NEW_API_KEY" });
  expect(environmentToPublish([named, rows[1]!])?.map(({ name }) => name)).toEqual(["NEW_API_KEY"]);
  expect(environmentToPublish([editedRow(renamed, { name: "API_KEY" }), rows[1]!])).toBeNull();
});
