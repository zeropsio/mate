import { expect, it } from "vite-plus/test";

import type { ZeropsUser } from "./api/account.ts";
import type { ZeropsSession } from "./session.ts";
import { makeZeropsSessionDriver } from "./account/session.ts";

/** The logins whose kept HQ sessions a load's first answer ends, the owner record naming `a`. */
async function endedOnLoad(stored: ZeropsSession | null, principal: string): Promise<string[]> {
  const ended: string[] = [];
  const driver = makeZeropsSessionDriver({
    loadStored: async () => stored,
    verify: async () => ({ kind: "user", user: { id: principal, email: "" } as ZeropsUser }),
    probe: async () => ({ kind: "unauthorized" }),
    adopt: () => undefined,
    forgetSession: () => undefined,
    openAccount: () => undefined,
    closeAccount: () => undefined,
    endKeptSessionsOf: (userId) => ended.push(userId),
    owner: { read: () => ({ userId: "a", loginGeneration: "g" }), write: () => undefined },
    withRefreshLock: (work) => work(),
    nowMs: () => 0,
    setTimer: () => () => undefined,
    random: () => 0,
    awake: () => true,
    newGeneration: () => "g2",
    reauth: () => undefined,
  });
  const answered = new Promise<void>((resolve) =>
    driver.subscribe(() => {
      if (driver.state().status !== "verifying") resolve();
    }),
  );
  const stop = driver.start();
  await answered;
  stop();
  return ended;
}

// witness: packages/client-runtime/src/zerops/account/session.ts | if (owner !== null && owner.userId !== effect.principal) → if (owner !== null && owner.userId === effect.principal)
it("ZV-STALE-OWNER: A load whose first answer names nobody, or a person other than the one the owner record names, ends that recorded login's kept HQ sessions; a load that names the recorded person keeps them; breaks: a Zerops sign-out or account switch made while no Mate tab was open leaves the previous person's HQ session live in this browser for up to six hours", async () => {
  const session = { accessToken: "t", expiresAt: "2026-12-11T12:00:00.000Z" };
  expect(await endedOnLoad(null, "a")).toEqual(["a"]);
  expect(await endedOnLoad(session, "b")).toEqual(["a"]);
  expect(await endedOnLoad(session, "a")).toEqual([]);
});
