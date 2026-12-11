import { expect, it } from "vite-plus/test";

import { aheadMateProject, makeMateTicketAhead, type TicketAheadHost } from "./mateTicketAhead.ts";

const ADDRESS = "https://v1.test";
const NOW = Date.parse("2026-01-01T00:00:00Z");
const SESSION = "v2";

/**
 * The browser's storage as the sign-in keeps it: person v3 shows organization v4, whose HQ issued
 * `SESSION`; the last visit remembered the Mate of project v5 in environment v6.
 */
const signedIn: Pick<Storage, "getItem"> = {
  getItem: (key) =>
    ({
      "zerops-mate.zerops-session-owner.v1": JSON.stringify({ userId: "v3" }),
      "zerops-mate.zerops-selection.v1:v3": JSON.stringify({ userId: "v3", clientId: "v4" }),
      "mate:account:v3:hq-sessions.v1": JSON.stringify({
        [`v4:hq:${ADDRESS}`]: { token: SESSION, expiresAtEpochMs: NOW + 3_600_000 },
      }),
      "mate:account:v3:mate:identities:v1": JSON.stringify({ v6: { projectId: "v5" } }),
    })[key] ?? null,
};

// witness: packages/client-runtime/src/data/adapters/mateTicketAhead.ts | const projectId = remembered?.[decodeURIComponent(environmentId)]?.projectId; → const projectId = environmentId;
it("AD-AHEADMATE: a reload names the Mate it opens from its address: a Mate's page by its project, a conversation by the remembered Mate of its environment, anything else none", () => {
  expect(
    ["/mate/v7", "/mate/new/v8", "/v6/v9", "/v10/v9", "/settings/general", "/"].map((path) =>
      aheadMateProject(signedIn, path),
    ),
  ).toEqual(["v7", null, "v5", null, null, null]);
});

// witness: packages/client-runtime/src/data/adapters/mateTicketAhead.ts | if (taken || asked !== projectId || session !== kept.session) return null; → if (taken) return null;
it("AD-AHEADTICKET: the Mate's ticket asked while the app loads goes to HQ with the kept session and is handed once, only for its project and only to the client holding that session", async () => {
  const asked: Array<string> = [];
  const ahead = () => {
    const host: TicketAheadHost = {
      storage: signedIn,
      pathname: "/v6/v9",
      fetch: async (url, init) => {
        asked.push(`${init.method} ${url} ${new Headers(init.headers).get("Authorization")}`);
        return Response.json({ ticket: "v11", expiresIn: 60 });
      },
      setTimeout: () => undefined,
    };
    return makeMateTicketAhead(ADDRESS, { orgId: "v4", session: SESSION }, host)!.ticket;
  };
  const held = ahead();
  expect(await held.take("v12", SESSION)).toBeNull();
  const other = ahead();
  expect(await other.take("v5", "v13")).toBeNull();
  const mine = ahead();
  expect(await (await mine.take("v5", SESSION))?.json()).toEqual({ ticket: "v11", expiresIn: 60 });
  expect(await mine.take("v5", SESSION)).toBeNull();
  expect(asked).toEqual(Array(3).fill(`POST ${ADDRESS}/api/mates/v5/ticket Bearer ${SESSION}`));
});
