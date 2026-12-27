import { SessionApi } from "@zerops/session/session.api";
import { SessionCore } from "@zerops/session/session.core";
import type { SessionAuth } from "@zerops/session/session.model";
import type { SessionStore } from "@zerops/session/session.store";
import { expect, it } from "vite-plus/test";

import { readingRenewals } from "./renewalAnswer";

const HELD = {
  accessToken: "v1",
  refreshToken: "r1",
  userId: "user",
  expiresAt: "2099-01-01T00:00:00.000Z",
} as SessionAuth;

// witness: apps/web/src/zerops/renewalAnswer.ts | if (isSessionAuth(answer)) return response; → return response;
it("CDS-RENEW-DEVICE: A device login's renewal answered without a session keeps the one it holds, and Zerops' refreshTokenInvalid ends it; breaks: one cut answer to a renewal signs the person out", async () => {
  const renewed = async (status: number, body: string) => {
    let held: SessionAuth | null = HELD;
    const store = {
      read: () => (held === null ? { kind: "empty" } : { kind: "session", auth: held }),
      write: (auth: SessionAuth) => {
        held = auth;
      },
      clearIf: () => {
        held = null;
      },
      acquire: async () => ({
        flying: () => {},
        landed: () => {},
        othersFlying: () => false,
        release: () => {},
      }),
    } as unknown as SessionStore;
    const api = new SessionApi(
      "https://zerops.test",
      readingRenewals(async () => new Response(body, { status })),
    );
    const page = { visible: () => true, onWake: () => () => {} };
    await new SessionCore({ api, store, page }).refresh("v1").catch(() => null);
    return held;
  };
  for (const body of ["{}", "", "<html></html>"]) expect(await renewed(200, body)).toEqual(HELD);
  const next = { ...HELD, accessToken: "v2", refreshToken: "r2" };
  expect(await renewed(200, JSON.stringify(next))).toEqual(next);
  expect(await renewed(400, '{"error":{"code":"refreshTokenInvalid"}}')).toBeNull();
});
