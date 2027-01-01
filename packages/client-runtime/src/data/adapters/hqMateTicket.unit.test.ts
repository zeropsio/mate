import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { HqError, type HqMateTicket, makeHqApi } from "../../zerops/hq/client.ts";
import { ZEROPS_READ_ONLY_DOOR_REASON } from "../../zerops/mateAccess.ts";
import { mateTicketIssuer } from "./hqMateTicket.ts";

/** The attempt's failure when HQ answers a Mate's ticket with this error. */
const attemptRefusedWith = (refusal: HqError) =>
  Effect.flip(
    mateTicketIssuer(() => ({ mateTicket: () => Promise.reject(refusal) })).issue({
      orgId: "v1",
      projectId: "v2",
    }),
  ).pipe(Effect.map(({ _tag, reason }) => ({ _tag, reason })));

// witness: packages/client-runtime/src/data/adapters/hqMateTicket.ts | if (cause.code === "mate_not_found") { → if (cause.code === "not_found") {
it.effect(
  "AD66: HQ's definitive refusal of a Mate's ticket (read-only, no Mate for the person) ends the attempt and is never retried as an outage",
  () =>
    Effect.gen(function* () {
      const blocked = (reason: string) => ({ _tag: "ConnectionBlockedError", reason });
      expect(
        yield* attemptRefusedWith(
          new HqError({
            kind: "refused",
            code: "forbidden",
            reason: "not_mate_opener",
            message: "v3",
          }),
        ),
      ).toEqual(blocked("read-only"));
      for (const code of [ZEROPS_READ_ONLY_DOOR_REASON, "not_in_list"]) {
        expect(
          yield* attemptRefusedWith(new HqError({ kind: "refused", code, message: "v3" })),
          code,
        ).toEqual(blocked("read-only"));
      }
      expect(
        yield* attemptRefusedWith(
          new HqError({ kind: "refused", code: "mate_not_found", message: "v3" }),
        ),
      ).toEqual(blocked("not-found"));
    }),
);

// witness: packages/client-runtime/src/data/adapters/hqMateTicket.ts | ticketRefused(cause) && → cause.kind === "refused" &&
it.effect(
  "AD-EXTENSION: An HTML 403 leaves grant extensions unanswered while a coded refusal stops them",
  () =>
    Effect.gen(function* () {
      const mate = { orgId: "v1", projectId: "v2" };
      for (const [response, expected] of [
        [() => new Response("<html>Forbidden</html>", { status: 403 }), "ConnectionTransientError"],
        [() => Response.json({ code: "forbidden" }, { status: 403 }), "ConnectionBlockedError"],
      ] as const) {
        let now = 0;
        const api = makeHqApi({
          reloadRequired: () => {},
          address: "https://hq.invalid",
          orgId: mate.orgId,
          fetch: async () => response(),
          accessToken: () => Promise.reject(new Error("no door")),
          openSocket: () => {
            throw new Error("no socket");
          },
          now: () => now,
          kept: {
            read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
            keep: () => {},
            forget: () => {},
          },
        });
        const issuer = mateTicketIssuer(
          () => api,
          () => now,
        );
        const failure = yield* Effect.flip(issuer.extend(mate));
        expect(failure._tag).toBe(expected);
        if (expected === "ConnectionTransientError") {
          now = 60_000;
          expect(yield* Effect.flip(issuer.extend(mate))).toMatchObject({
            unanswered: { by: "hq", sinceMs: 0 },
          });
        }
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/hqMateTicket.ts | if (asking.has(key)) return named(askingAnswer.get(key)); → if (asking.has(key)) return Promise.resolve(null);
it.effect(
  "AD-PRIME-ASKING: While a connection attempt is asking HQ for the Mate's ticket, asking ahead answers the Mate that attempt's ticket names and asks HQ nothing more; breaks: the door hears no Mate and reads the descriptor before the socket, though the ticket names the Mate's environment and version",
  () =>
    Effect.gen(function* () {
      let asks = 0;
      let answer: (ticket: HqMateTicket) => void = () => {};
      const issuer = mateTicketIssuer(() => ({
        mateTicket: () => {
          asks += 1;
          return new Promise<HqMateTicket>((resolve) => {
            answer = resolve;
          });
        },
      }));
      const mate = { orgId: "v1", projectId: "v2" };
      const attempt = yield* Effect.forkChild(issuer.issue(mate));
      yield* Effect.yieldNow;
      const named = issuer.prime(mate);
      answer({
        ticket: "v3",
        expiresIn: 60,
        origin: "https://v4.example",
        grantSeconds: 3600,
        serviceId: "v5",
        environmentId: "v6",
        serverVersion: "1.2.3",
        face: "v7",
        entry: "operates",
      });
      yield* Fiber.join(attempt);
      expect(yield* Effect.promise(() => named)).toEqual({
        origin: "https://v4.example",
        serviceId: "v5",
        environmentId: "v6",
        serverVersion: "1.2.3",
        label: "v7",
      });
      expect(asks).toBe(1);
    }),
);

/** What the attempt carries when HQ's ticket answer names this engine. */
const issuedWith = (engine: HqMateTicket["engine"]) =>
  mateTicketIssuer(() => ({
    mateTicket: () =>
      Promise.resolve({
        ticket: "v3",
        expiresIn: 60,
        origin: "https://v4.example",
        grantSeconds: 3600,
        serviceId: "v5",
        entry: "operates" as const,
        ...(engine === undefined ? {} : { engine }),
      }),
  })).issue({ orgId: "v1", projectId: "v2" });

// witness: packages/client-runtime/src/data/adapters/hqMateTicket.ts | Number.isInteger(protocol) && protocol > 0 → Number.isInteger(protocol) && protocol >= 0
it.effect(
  "AD-TICKETENGINE: A Mate's ticket carries the engine protocol HQ names, and none it cannot",
  () =>
    Effect.gen(function* () {
      expect((yield* issuedWith({ protocol: 1 })).engine).toEqual({ protocol: 1 });
      expect((yield* issuedWith({ protocol: 0 })).engine).toBeUndefined();
      expect((yield* issuedWith(undefined)).engine).toBeUndefined();
    }),
);

// witness: packages/client-runtime/src/data/adapters/hqMateTicket.ts | now() - told.sinceMs < SILENCE_TOLD_MS → true
it.effect(
  "AD-SILENCE: An ask for a Mate's ticket that Zerops or HQ left unanswered for a minute, extensions counted, says whose silence it is and since its first ask, and any answer of HQ's ends it; breaks: a page paused by a silent Zerops counts seconds as if its Mate were down",
  () =>
    Effect.gen(function* () {
      let nowMs = 0;
      let answer = new HqError({ kind: "unavailable", code: "zerops_unanswered", message: "v3" });
      const issuer = mateTicketIssuer(
        () => ({ mateTicket: () => Promise.reject(answer) }),
        () => nowMs,
      );
      const mate = { orgId: "v1", projectId: "v2" };
      const said = (atMs: number, ask: "issue" | "extend") =>
        Effect.suspend(() => {
          nowMs = atMs;
          return Effect.flip(issuer[ask](mate));
        }).pipe(Effect.map((error) => ("unanswered" in error ? error.unanswered : undefined)));
      expect(yield* said(1_000, "extend")).toBeUndefined();
      expect(yield* said(61_000, "issue")).toEqual({ by: "zerops", sinceMs: 1_000 });
      // HQ said no Mate is linked: it answered, so the next silence starts anew, and is HQ's own.
      answer = new HqError({ kind: "refused", code: "mate_not_connected", message: "v3" });
      expect(yield* said(62_000, "issue")).toBeUndefined();
      answer = new HqError({ kind: "unavailable", code: "network", message: "v3" });
      expect(yield* said(70_000, "issue")).toBeUndefined();
      expect(yield* said(130_000, "issue")).toEqual({ by: "hq", sinceMs: 70_000 });
      // Hours with nobody asking are no silence: the next failure begins one of its own.
      expect(yield* said(36_000_000, "issue")).toBeUndefined();
      expect(yield* said(36_060_000, "issue")).toEqual({ by: "hq", sinceMs: 36_000_000 });
    }),
);

// witness: packages/client-runtime/src/data/adapters/hqMateTicket.ts | (cause.code === "network" && !online) → false
it.effect(
  "AD-SILENCE-OFFLINE: An ask that never left a browser offline is nobody's silence, and one HQ left to time out is counted from when it was asked; breaks: a person's own lost Wi-Fi is told as Mate's servers not answering",
  () =>
    Effect.gen(function* () {
      let nowMs = 0;
      let online = false;
      let takesMs = 0;
      const issuer = mateTicketIssuer(
        () => ({
          mateTicket: () => {
            nowMs += takesMs;
            return Promise.reject(
              new HqError({ kind: "unavailable", code: "network", message: "v3" }),
            );
          },
        }),
        () => nowMs,
        () => online,
      );
      const said = (atMs: number) =>
        Effect.suspend(() => {
          nowMs = atMs;
          return Effect.flip(issuer.issue({ orgId: "v1", projectId: "v2" }));
        }).pipe(Effect.map((error) => ("unanswered" in error ? error.unanswered : undefined)));
      expect(yield* said(1_000)).toBeUndefined();
      expect(yield* said(90_000)).toBeUndefined();
      online = true;
      takesMs = 70_000;
      expect(yield* said(100_000)).toEqual({ by: "hq", sinceMs: 100_000 });
    }),
);
