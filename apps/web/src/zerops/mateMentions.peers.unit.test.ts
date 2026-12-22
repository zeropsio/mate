import { describe, expect, it } from "vite-plus/test";

import {
  mateMentionName,
  mateMentionNotes,
  mateMentionText,
  mateMenuDescription,
  withPeers,
  type MentionableMate,
} from "./mateMentions";

const OWN: MentionableMate = {
  projectId: "p-fia",
  name: "Fia",
  project: "Mate Web",
  appId: undefined,
  tint: "violet",
  shape: "gem",
};
const PEER = { ownerUserId: "u-ada", ownerName: "Ada K.", projectName: "Docs" };

describe("withPeers", () => {
  // witness: apps/web/src/zerops/mateMentions.ts | if (held.has(peer.projectId) || peer.mateName.trim() === "") return; → if (peer.mateName.trim() === "") return;
  it("CDS-PEERSMERGED: own Mates stay first and theirs; colleagues' follow, straight before Send before none", () => {
    const merged = withPeers(
      [OWN],
      {
        read: "answered",
        mates: [
          { ...PEER, projectId: "p-fia", mateName: "Fia" },
          { ...PEER, projectId: "p-kei", mateName: "Kei" },
        ],
        unreached: [
          {
            ...PEER,
            projectId: "p-rex",
            mateName: "Rex",
            reason: "owner_only",
            lacking: [],
            words: "No.",
          },
          {
            ...PEER,
            projectId: "p-lumi",
            mateName: "Lumi",
            reason: "send",
            lacking: ["Jana"],
            words: "Waits.",
          },
        ],
      },
      {},
    );
    expect(merged.map((mate) => mate.name)).toEqual(["Fia", "Kei", "Lumi", "Rex"]);
    expect(merged[0]?.owner).toBeUndefined();
    expect(merged[2]?.waits).toEqual({ reason: "send", words: "Waits." });
  });

  // witness: apps/web/src/zerops/mateMentions.ts | if (peers.read !== "answered") return own; → if (peers.read !== "answered") return [];
  it("CDS-PEERSSILENT: HQ silent keeps the person's own Mates", () => {
    expect(withPeers([OWN], { read: "silent" }, {})).toEqual([OWN]);
  });
});

describe("two Mates of one name", () => {
  const named = () =>
    withPeers(
      [{ ...OWN, projectId: "p-vera", name: "Vera", project: "Billing" }],
      {
        read: "answered",
        // HQ's own shape: the project's whole name, and no project apart.
        mates: [{ ...PEER, projectId: "p-vera-ada", projectName: "", mateName: "Docs - Vera" }],
        unreached: [],
      },
      {},
    );

  // witness: apps/web/src/zerops/mateMentions.ts | if (told !== key) byName.set(told, [mate]); → if (told !== key) byName.set(told, byName.get(key)!);
  it("CDS-NAMESAKEPICK: a pick of either writes a name that tells the Mate of that one alone; breaks: picking one Vera asks the other person's Vera too", () => {
    const mates = named();
    expect(mates.map((mate) => mateMentionText(mateMentionName(mate, mates)))).toEqual([
      '@"Vera (Billing)"',
      '@"Vera (Docs)"',
    ]);
    for (const mate of mates) {
      const notes = mateMentionNotes(
        `ask ${mateMentionText(mateMentionName(mate, mates))} now`,
        mates,
        undefined,
      );
      expect(notes).toHaveLength(1);
      expect(notes[0]).toContain(`(to set to that projectId)`);
      expect(notes[0]).toContain(`projectId ${mate.projectId})`);
    }
  });

  // witness: apps/web/src/zerops/mateMentions.ts | named.length === 1 ? mateMentionNote(named[0]!, ownAppId) : namesakesNote(named), → mateMentionNote(named[0]!, ownAppId),
  it("CDS-NAMESAKETYPED: the bare name typed has the Mate ask which one is meant, and message neither", () => {
    const notes = mateMentionNotes("ask @Vera now", named(), undefined);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("projectId p-vera)");
    expect(notes[0]).toContain("projectId p-vera-ada)");
    expect(notes[0]).toContain("message none of these before they answer");
  });
});

describe("mateMenuDescription", () => {
  // witness: apps/web/src/zerops/mateMentions.ts | return `${where} · ${why}`; → return where;
  it("CDS-PEERWORDS: a colleague's Mate says whose it is and HQ's reason", () => {
    const [, lumi] = withPeers(
      [OWN],
      {
        read: "answered",
        mates: [],
        unreached: [
          {
            ...PEER,
            projectId: "p-lumi",
            mateName: "Lumi",
            reason: "send",
            lacking: ["Jana"],
            words: "Waits for a Send.",
          },
        ],
      },
      {},
    );
    expect(mateMenuDescription(OWN)).toBe("Mate Web");
    expect(mateMenuDescription(lumi!)).toBe("Ada K.'s · Docs · Waits for a Send.");
    expect(
      mateMenuDescription({
        ...lumi!,
        waits: { reason: "owner_only", words: "Docs - Lumi's owner…" },
      }),
    ).toBe("Ada K.'s · Docs · Only Ada K.'s own Mates can ask it");
    expect(mateMentionNotes("ask @Lumi", [OWN, lumi!], undefined)[0]).toContain(
      "The ask waits for a person's Send: Waits for a Send.",
    );
  });
});
