import { expect, it } from "@effect/vitest";
import { AtomRegistry } from "effect/reactivity";

import { makeAccountStore, readsOfState } from "../store.ts";
import { demandGithubVisibility } from "./githubVisibility.ts";

/** The fake answers at once, so a few microtasks carry each read to its commit. */
const settle = async () => {
  for (let tick = 0; tick < 10; tick++) await Promise.resolve();
};

// witness: packages/client-runtime/src/data/projections/githubVisibility.ts | if (status === 404) return "hidden"; → if (status === 404) return "unknown";
it("AD-GITHUBVISIBILITY: GitHub's 404 to a reader with no sign-in lands once as a hidden repository and a second demand asks no more, while a 403 lands nothing; breaks: the origin card never learns a repository is private, or asks GitHub on every open", async () => {
  const asked: Array<{ readonly url: string; readonly credentials: unknown }> = [];
  const answers = new Map([
    ["https://api.github.com/repos/acme/shop", 404],
    ["https://api.github.com/repos/acme/limit", 403],
  ]);
  const fetch = ((url: string, init?: RequestInit) => {
    asked.push({ url, credentials: init?.credentials });
    return Promise.resolve(new Response(null, { status: answers.get(url) ?? 500 }));
  }) as unknown as NonNullable<Parameters<typeof demandGithubVisibility>[0]["fetch"]>;
  const store = makeAccountStore(AtomRegistry.make());
  const hidden = "https://api.github.com/repos/acme/shop";
  const limited = "https://api.github.com/repos/acme/limit";
  const first = demandGithubVisibility({ store, address: hidden, fetch });
  const other = demandGithubVisibility({ store, address: limited, fetch });
  await settle();
  first();
  demandGithubVisibility({ store, address: hidden, fetch })();
  await settle();
  const read = readsOfState(store.state());
  const fact = read.fact("githubVisibility", hidden);
  expect(fact.kind === "known" ? fact.value.visibility : fact.kind).toBe("hidden");
  expect(read.fact("githubVisibility", limited).kind).not.toBe("known");
  expect(asked).toEqual([
    { url: hidden, credentials: "omit" },
    { url: limited, credentials: "omit" },
  ]);
  other();
});
