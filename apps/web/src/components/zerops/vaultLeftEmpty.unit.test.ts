import type { VaultScope, VaultView } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";
import { showOf, vaultGroups, vaultNeeds } from "./vault/vaultGroups.logic";

const value = (key: string, over: Partial<VaultScope["values"][number]> = {}) => ({
  id: key,
  key,
  sensitive: false,
  value: "",
  createdAt: null,
  changedAt: null,
  madeByZerops: false,
  readers: [],
  ...over,
});

// witness: apps/web/src/components/zerops/vault/vaultGroups.logic.ts | value.leftEmpty === true ? "leftEmpty" : "unset" → "unset"
it("MN-VAULT-LEFT-EMPTY: A value a person left empty reads as left empty and is not among those that wait for one; breaks: the vault goes on asking for a value a person said stays empty", () => {
  const values = [
    value("FORGOTTEN"),
    value("LEFT", { leftEmpty: true }),
    value("UNREAD", { leftEmpty: "unread" }),
  ];
  const view = {
    scopes: [
      {
        ref: { kind: "shared" },
        id: "shared",
        hostname: null,
        kind: "shared",
        serviceType: null,
        editable: true,
        values,
        reads: [],
        startedAt: null,
        running: false,
        deploying: false,
      },
    ],
  } as unknown as VaultView;
  const needs = vaultNeeds(vaultGroups(view, { kind: "everything" }, ""));
  expect(needs.unset.map((entry) => entry.value.key)).toEqual(["FORGOTTEN"]);
  expect(values.map((each) => showOf(each).kind)).toEqual(["unset", "leftEmpty", "empty"]);
});
