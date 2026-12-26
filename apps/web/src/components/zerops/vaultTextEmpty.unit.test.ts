import type { VaultScope } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";
import {
  diffVaultText,
  openVaultText,
  pasteIntoText,
  reviewedWrites,
  vaultToText,
} from "./vault/vaultText.logic";

const shared = (values: Readonly<Record<string, string>>): VaultScope => ({
  ref: { kind: "shared" },
  id: "shared",
  hostname: null,
  kind: "shared",
  serviceType: null,
  editable: true,
  values: Object.entries(values).map(([key, value]) => ({
    id: key,
    key,
    sensitive: false,
    value,
    createdAt: null,
    changedAt: null,
    madeByZerops: false,
    readers: [],
  })),
  reads: [],
  startedAt: null,
  running: false,
  deploying: false,
});

// witness: apps/web/src/components/zerops/vault/vaultText.logic.ts | .filter((value) => value.sensitive || awaitsSecret(value)) → .filter((value) => value.sensitive)
it("MN-VAULTEMPTY: A secret held empty stands empty among the sensitive lines, left alone it writes nothing, and a value typed there is saved hidden; breaks: opening a vault as text rewrites an empty secret, or its first value is saved in clear", () => {
  const vault = shared({ API_KEY: "", LOG_LEVEL: "" });
  const text = vaultToText(vault);
  expect(text).toEqual({ plain: "LOG_LEVEL=", sensitive: "API_KEY=" });
  expect(diffVaultText(vault, openVaultText(vault)).writes).toEqual([]);
  expect(
    diffVaultText(vault, openVaultText(vault, { ...text, sensitive: "API_KEY=t" })).writes,
  ).toEqual([
    { kind: "update", id: "API_KEY", key: "API_KEY", value: "t", sensitive: true, from: null },
  ]);
  expect(pasteIntoText({ plain: "", sensitive: "" }, "API_KEY=\nLOG_LEVEL=x")).toEqual({
    plain: "LOG_LEVEL=x",
    sensitive: "API_KEY=",
  });
});

// witness: apps/web/src/components/zerops/vault/vaultText.logic.ts | for (const was of opened) { → for (const was of scope.values) {
it("MN-VAULTTEXTOVER: Text writes only what the person changed since it was opened: a variable added meanwhile stays, one changed or removed meanwhile is told where the text changes it too; breaks: editing one variable as text removes another somebody just added", () => {
  const stamped = (values: Readonly<Record<string, readonly [string, string]>>): VaultScope => {
    const scope = shared(Object.fromEntries(Object.entries(values).map(([k, [v]]) => [k, v])));
    return {
      ...scope,
      values: scope.values.map((value) => ({
        ...value,
        changedAt: values[value.key]?.[1] ?? null,
      })),
    };
  };
  const opened = openVaultText(
    stamped({ A: ["1", "t0"], B: ["1", "t0"], C: ["1", "t0"], D: ["1", "t0"] }),
    { plain: "A=mine\nB=mine\nC=1", sensitive: "" },
  );
  // Meanwhile A changed, B went, C changed, D changed and E came.
  const now = stamped({ A: ["2", "t1"], C: ["2", "t1"], D: ["2", "t1"], E: ["new", "t1"] });
  const { writes, overtaken } = diffVaultText(now, opened);
  expect(writes).toEqual([
    { kind: "add", key: "B", value: "mine", sensitive: false },
    { kind: "update", id: "A", key: "A", value: "mine", sensitive: false, from: "t1" },
    { kind: "remove", id: "D", key: "D", from: "t1" },
  ]);
  expect([...overtaken]).toEqual([
    ["A", "changed"],
    ["B", "removed"],
    ["D", "changed"],
  ]);
  expect(reviewedWrites(now, { ...opened, writes })).toEqual({ writes, overtaken });
});
