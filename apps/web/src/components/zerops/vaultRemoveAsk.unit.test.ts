import {
  vaultImpact,
  vaultRemoval,
  type VaultScope,
  type VaultView,
  type VaultWrite,
} from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";
import { removalUsage, removeAsk, reviewLine } from "./vault/vault.logic";
import { VAULT_MATE_FIXTURE as view } from "./vault/vaultFixture";
import { usedByWords } from "./vault/vaultGroups.logic";
import { diffVaultText, openVaultText } from "./vault/vaultText.logic";

const shared = view.scopes.find((scope) => scope.kind === "shared")!;
const app = view.scopes.find((scope) => scope.kind === "runtime")!;
const mate = view.scopes.find((scope) => scope.kind === "mate")!;
const byName = { ...app, reads: [] };
const fallback = { ...view, scopes: [{ ...shared, values: app.values }, byName] };
const lost = "The saved value can't be brought back.";

function removing(scope: VaultScope, key: string, vault: VaultView = view) {
  const edit = openVaultText(scope, { plain: "", sensitive: "" });
  const write = diffVaultText(scope, edit).writes.find((each) => each.key === key);
  if (write?.kind !== "remove") throw new Error(key);
  const review = {
    mateName: null,
    impactOf: (change: VaultWrite) => vaultImpact(vault, scope.ref, change),
    removalOf: (id: string) => vaultRemoval(vault, scope.ref, id),
  };
  const removal = review.removalOf(write.id);
  const value = scope.values.find((each) => each.id === write.id)!;
  const usedBy = removalUsage(removal, usedByWords(value, scope, null));
  return {
    ask: removeAsk(key, removal, usedBy),
    line: reviewLine(write, review, new Map()),
    review,
    write,
  };
}

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | if (removal.confirmation === "direct") return null; → if (removal.usage === "none") return null;
it("MN-VAULTREMOVEASKS: Removing a saved value asks first by its key, also when no app reads it, and says which app stops working and that the value can't be brought back; only an empty value nothing reads goes at the press; breaks: one press deletes a secret only that person holds", () => {
  expect(removing(shared, "STRIPE_SECRET_KEY").ask).toEqual({
    title: "Remove STRIPE_SECRET_KEY for good?",
    description: `No app uses it yet.\n${lost}`,
    confirm: "Remove",
    tone: "destructive",
  });
  const rows = [
    [
      removing(shared, "SESSION_SECRET"),
      "appdev and appstage read it. After the next restart they get only the text ${SESSION_SECRET}, so what needs the value stops working.",
    ],
    [
      removing(byName, "FEATURE_FLAGS", { ...view, scopes: [shared, byName] }),
      "appdev reads it. After the next restart it won't have it, so what needs the value stops working.",
    ],
    [
      removing(byName, "FEATURE_FLAGS", fallback),
      "appdev gets the shared vault's FEATURE_FLAGS after the next restart.",
    ],
  ] as const;
  for (const [{ ask, line }, words] of rows) {
    expect(ask?.description).toBe(`${words}\n${lost}`);
    expect(line.consequence).toContain("appdev");
    expect(line.state).toBe("held");
  }
});

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | const absent = hostnames(removal.absent); → const absent = hostnames([...removal.absent, ...removal.defaulted]);
it("MN-VAULTREMOVEDEFAULT: Removal warns only the app that loses the variable and names the app that uses its default", () => {
  const stage = view.scopes.find((scope) => scope.hostname === "appstage")!;
  const value = shared.values.find((each) => each.key === "LOG_LEVEL")!;
  const entry = {
    key: "LOG",
    template: "${LOG_LEVEL:-info}",
    refs: [{ kind: "value", name: value.key, scope: shared.ref, key: value.key }],
  } as const;
  const reader = { ...value.readers[0]!, via: ["LOG"], defaulted: true } as const;
  const other = {
    serviceId: stage.id,
    hostname: "appstage",
    via: [value.key],
    state: "live",
  } as const;
  for (const readers of [[reader], [reader, other]]) {
    const scope = { ...shared, values: [{ ...value, readers }] };
    const { ask, line } = removing(scope, value.key, {
      ...view,
      scopes: [scope, { ...app, reads: [entry] }, ...(readers.length === 1 ? [] : [stage])],
    });
    expect(ask?.description).toContain("appdev uses its configured default for LOG_LEVEL");
    expect(ask?.description).not.toContain("appdev reads it");
    const warning = "appstage reads it. After the next restart it won't have it";
    expect(ask?.description?.includes(warning)).toBe(readers.length === 2);
    expect(line.consequence).toContain("appdev");
  }
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | saved: { mate: ASK, → saved: { mate: DIRECT,
it("MN-VAULTREVIEWASKS: Text review and the row both ask before removing a saved value even when only the Mate reads it", () => {
  const cases = [
    [mate, "TEST_ACCOUNTS", true, false],
    [shared, "STRIPE_SECRET_KEY", true, false],
    [shared, "STRIPE_SECRET_KEY", false, true],
    [byName, "FEATURE_FLAGS", true, true],
  ] as const;
  for (const [scope, key, complete, askEmpty] of cases) {
    const saved = scope.values.find((value) => value.key === key)!;
    const empty = { ...saved, sensitive: false, value: "" };
    for (const value of [saved, empty, saved]) {
      const part = { ...scope, values: [value] };
      const { ask, line } = removing(part, key, { ...view, scopes: [part], complete });
      const asks = value === saved || askEmpty;
      expect(ask !== null).toBe(asks);
      expect(line.state).toBe(asks ? "held" : "ready");
    }
  }
});

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | return VAULT_READERS_UNKNOWN; → return "nothing reads it";
it("MN-VAULTUNKNOWN: A partial read cannot tell a person that no app reads the value they are removing", () => {
  for (const complete of [false, true, false]) {
    const { ask, line } = removing(shared, "STRIPE_SECRET_KEY", { ...view, complete });
    expect(ask?.description).toContain(complete ? "No app uses it yet" : "not known");
    expect(line.consequence).toContain(complete ? "nothing reads it" : "not known");
  }
});

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | confirmed.get(write.id) === write.from → confirmed.has(write.id)
it("MN-VAULTREVIEWVERSION: Confirming a removal in text review never confirms a replacement that arrives before Apply", () => {
  const { write, review } = removing(mate, "TEST_ACCOUNTS");
  const confirmed = new Map([[write.id, write.from]]);
  const state = (from: string | null, id = write.id) =>
    reviewLine({ ...write, id, from }, review, confirmed).state;
  expect(state(write.from)).toBe("confirmed");
  expect(state("2026-10-07T12:00:00Z")).toBe("held");
  expect(state(write.from, "replacement")).toBe("held");
});

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | const hosts = hostnames(removal.literal); → const hosts = hostnames(removal.shared);
it("MN-VAULTREVIEWWARNING: When an app falls back to Shared, text review still warns about another app that references the removed value", () => {
  const stage = view.scopes.find((scope) => scope.hostname === "appstage")!;
  const value = byName.values[0]!;
  const reader = {
    serviceId: stage.id,
    hostname: "appstage",
    via: ["FLAGS"],
    state: "live",
  } as const;
  const owner = { ...byName, values: [{ ...value, readers: [...value.readers, reader] }] };
  const entry = {
    key: "FLAGS",
    template: "${appdev_FEATURE_FLAGS}",
    refs: [{ kind: "value", name: "appdev_FEATURE_FLAGS", scope: owner.ref, key: value.key }],
  } as const;
  const { line } = removing(owner, value.key, {
    ...view,
    scopes: [{ ...shared, values: [value] }, owner, { ...stage, reads: [entry] }],
  });
  expect(line.consequence).toContain("appstage reads it");
  expect(line.consequence).toContain("would get its name");
});
