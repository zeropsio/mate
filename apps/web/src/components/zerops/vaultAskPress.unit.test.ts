import { expect, it } from "vite-plus/test";
import {
  type VaultAsk,
  type VaultAskPress,
  type VaultAskSource,
  type VaultAskState,
  vaultAskView,
} from "./vault/vaultRequest.logic";

const ASKED_AT = "2026-10-07T11:55:00Z";

const ask = (over: Partial<VaultAsk> = {}): VaultAsk => ({
  key: "TEST_PASSWORD",
  label: "Test account password",
  scope: { kind: "service", hostname: "zcp" },
  sensitive: true,
  reason: "To sign in to the shop as a test customer.",
  askedAt: ASKED_AT,
  ...over,
});

// The key in the vault, written after the ask: what a Save's own write reads as once it went in.
const written: VaultAskState = {
  kind: "filled",
  held: {
    id: "env-1",
    key: "TEST_PASSWORD",
    sensitive: true,
    value: null,
    createdAt: "2026-10-07T12:00:00Z",
    changedAt: "2026-10-07T12:00:00Z",
    madeByZerops: false,
    readers: [],
  },
};

const source = (
  asked: VaultAsk,
  pending: VaultAskPress | null,
  matesOwn: boolean,
): VaultAskSource => ({
  ask: asked,
  mateName: "Wren",
  record: { state: "open", answer: null },
  vault: written,
  matesOwn,
  pending,
  refusal: null,
  nameOf: () => undefined,
  clock: () => "12:00",
});

const PRODUCTION = ask({
  environment: { kind: "production", projectId: "proj-production", name: "Production" },
  restart: [{ serviceId: "svc-app", hostname: "app" }],
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | vault.kind === "filled" && pending?.pressed !== "save" → vault.kind === "filled"
it("MN-OWN-SAVE: A Save still under way keeps the card's field and its press while the vault already reads the value that Save wrote, telling the Mate or restarting its readers, in the Mate's own vault and in production alike, and only a value written elsewhere since the ask reads as given; breaks: the card passes through a shorter 'Added in the Vault since it asked' height between saving and saved", () => {
  for (const [asking, matesOwn] of [
    [ask(), true],
    [PRODUCTION, false],
  ] as const) {
    for (const step of ["restart", "tell"] as const) {
      const view = vaultAskView(source(asking, { pressed: "save", step }, matesOwn));
      expect(view.body.kind).toBe("field");
      expect(view.main?.does).toBe("save");
      expect(view.state.kind).toBe("working");
    }
    // The value given in the Vault since the ask, its own press under way: given.
    const given = vaultAskView(source(asking, { pressed: "useGiven", step: "tell" }, matesOwn));
    expect(given.body.kind).toBe("given");
    expect(given.main?.does).toBe("useGiven");
  }
});
