import type { VaultScope } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";
import { diffVaultText, pasteIntoText, vaultToText } from "./vault/vaultText.logic";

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

// witness: apps/web/src/components/zerops/vault/vaultText.logic.ts | if (value === "" && current.value === "") return; →
// witness: apps/web/src/components/zerops/vault/vaultText.logic.ts | .filter((value) => value.sensitive || awaitsSecret(value)) → .filter((value) => value.sensitive)
it("VT-EMPTY: A secret held empty stands empty among the sensitive lines, left alone it writes nothing, and a value typed there is saved hidden; breaks: opening a vault as text rewrites an empty secret, or its first value is saved in clear", () => {
  const vault = shared({ API_KEY: "", LOG_LEVEL: "" });
  const text = vaultToText(vault);
  expect(text).toEqual({ plain: "LOG_LEVEL=", sensitive: "API_KEY=" });
  expect(diffVaultText(vault, text).writes).toEqual([]);
  expect(diffVaultText(vault, { ...text, sensitive: "API_KEY=t" }).writes).toEqual([
    { kind: "update", id: "API_KEY", key: "API_KEY", value: "t", sensitive: true },
  ]);
  expect(pasteIntoText({ plain: "", sensitive: "" }, "API_KEY=\nLOG_LEVEL=x")).toEqual({
    plain: "LOG_LEVEL=x",
    sensitive: "API_KEY=",
  });
});
