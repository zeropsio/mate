import { afterEach, expect, it } from "vite-plus/test";

import { withPersonAhead } from "./personAhead.ts";

const API = "https://api.example.test";
const page = globalThis as { __matePersonAhead?: unknown };
afterEach(() => {
  delete page.__matePersonAhead;
});

/** The app's reads of the person after the boot entry asked with session `a` and heard `answer`. */
function appAfterBoot(answer: Response | null) {
  page.__matePersonAhead = { authorization: "Bearer a", answer: Promise.resolve(answer) };
  const app = withPersonAhead(API, async () => new Response("own"));
  return async (session: string) =>
    (
      await app(`${API}/api/rest/public/user/info`, {
        headers: { Authorization: `Bearer ${session}` },
      })
    ).text();
}

// witness: packages/client-runtime/src/data/adapters/personAhead.ts | ahead.authorization !== new Headers(init?.headers).get("Authorization") → ahead.authorization === ""
it("AD-PERSON-AHEAD: The person asked while the app loads answers the app's first read of the same session, once; another session's read, and one after a failure, asks Zerops itself; breaks: a person who switches accounts is shown the one before", async () => {
  const same = appAfterBoot(new Response("ahead"));
  expect([await same("a"), await same("a")]).toEqual(["ahead", "own"]);
  expect(await appAfterBoot(new Response("ahead"))("b")).toBe("own");
  expect(await appAfterBoot(null)("a")).toBe("own");
});
