import { expect, it } from "vite-plus/test";
import { removeAsk } from "./vault/vault.logic";

const none = { literal: [], absent: [], shared: [] };
const lost = "The saved value can't be brought back.";

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | if (held.unset && unread) return null; → if (unread) return null;
it("MN-VAULTREMOVEASKS: Removing a saved value asks first by its key, also when no app reads it, and says which app stops working and that the value can't be brought back; only an empty value nothing reads goes at the press; breaks: one press deletes a secret only that person holds", () => {
  const saved = { unset: false, usedBy: "No app uses it yet." };
  expect(removeAsk("TOKEN", saved, none)).toEqual({
    title: "Remove TOKEN for good?",
    description: `No app uses it yet.\n${lost}`,
    confirm: "Remove",
    tone: "destructive",
  });
  const rows = [
    [
      { ...none, literal: ["app", "api"] },
      "app and api read it. After the next restart they get only the text ${TOKEN}, so what needs the value stops working.",
    ],
    [
      { ...none, absent: ["app"] },
      "app reads it. After the next restart it won't have it, so what needs the value stops working.",
    ],
    [{ ...none, shared: ["app"] }, "app gets the shared vault's TOKEN after the next restart."],
  ] as const;
  for (const [removal, words] of rows)
    expect(removeAsk("TOKEN", saved, removal)?.description).toBe(`${words}\n${lost}`);
  expect(removeAsk("TOKEN", { ...saved, unset: true }, none)).toBeNull();
});
