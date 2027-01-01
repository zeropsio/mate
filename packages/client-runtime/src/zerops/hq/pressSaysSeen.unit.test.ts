import { expect, it } from "vite-plus/test";

import { makeHqApi } from "./client.ts";

const SEEN = "2026-12-29T05:00:00Z";
const NAMED = { repos: ["web"], setup: true, environments: ["preview"] };

// witness: packages/client-runtime/src/zerops/hq/client.ts | const seenQuery = (seen: string) => `seen=${encodeURIComponent(seen)}`; → const seenQuery = (_seen: string) => "";
it("HQE-PRESS-SEEN: Every press that deletes or disconnects a thing says to HQ which one its page showed; breaks: Delete on an old page takes a repository, a key or a connection made after it", async () => {
  const sent: Array<string> = [];
  const answers: Array<unknown> = [];
  const api = makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.test",
    orgId: "org",
    openSocket: () => {
      throw new Error("no socket here");
    },
    accessToken: async () => ({ token: "person-token", expiresAt: "2099-01-01T00:00:00.000Z" }),
    fetch: async (called, init) => {
      const url = new URL(called);
      if (url.pathname === "/api/door")
        return Response.json({ session: "session-1", expiresAt: "2099-01-01T00:00:00.000Z" });
      const seen = url.searchParams.get("seen") ?? JSON.parse(String(init?.body)).seen;
      sent.push(`${url.pathname} ${String(seen)}`);
      if (url.pathname.endsWith("/kept-git")) answers.push(JSON.parse(String(init?.body)));
      return new Response(null, { status: 204 });
    },
  });
  const presses = [
    () => api.deleteRepo("shop", "web", SEEN),
    () => api.unfollowRepoUpstream("shop", "web", "https://github.com/o/web"),
    () => api.removeAiKey("anthropic", SEEN),
    () => api.stopIntake("shop", "o/web"),
    () => api.disconnectSlack(SEEN),
    () => api.disconnectDiscord(SEEN),
    () => api.stopAppChannel("shop", "slack", "C1"),
    () => api.answerKeptGit("shop", "delete", SEEN, NAMED),
  ];
  for (const press of presses) await press();
  expect(sent).toEqual([
    `/api/apps/shop/repos/web ${SEEN}`,
    "/api/apps/shop/repos/web/upstream https://github.com/o/web",
    `/api/org/ai-keys/anthropic ${SEEN}`,
    "/api/apps/shop/intake o/web",
    `/api/org/slack ${SEEN}`,
    `/api/org/discord ${SEEN}`,
    "/api/apps/shop/slack C1",
    `/api/apps/shop/kept-git ${SEEN}`,
  ]);
  expect(answers).toEqual([{ answer: "delete", seen: SEEN, deletes: NAMED }]);
});
