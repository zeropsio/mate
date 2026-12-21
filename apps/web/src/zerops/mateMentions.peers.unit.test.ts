import { describe, expect, it } from "vite-plus/test";

import {
  mateMentionNotes,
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

describe("mateMenuDescription", () => {
  // witness: apps/web/src/zerops/mateMentions.ts | return mate.waits === undefined ? where : `${where} · ${mate.waits.words}`; → return where;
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
    expect(mateMentionNotes("ask @Lumi", [OWN, lumi!], undefined)[0]).toContain(
      "The ask waits for a person's Send: Waits for a Send.",
    );
  });
});
