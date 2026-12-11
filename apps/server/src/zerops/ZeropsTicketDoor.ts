/**
 * ZeropsTicketDoor — what HQ says of a ticket a browser presents. The Mate holds no ticket and no
 * list of people: it redeems each presented ticket at HQ's Mate door under its own project key
 * (mate-hq `spec/protocol.md`, "Mate link", Ticket redeem) and admits on that answer alone. A
 * ticket never becomes a session.
 *
 * HQ takes a ticket once, so the Mate asks once per presented ticket, and once more only under the
 * key it holds by then when HQ refused the key it asked with. HQ's `200`
 * admits and its `409 conflict/ticket_refused` refuses; anything else (no key, no answer within
 * the wait, another status, a body this build cannot read) decides nothing, so nobody is admitted
 * on that ticket and the browser asks a new one. Only a ticket's form is asked about, and only so
 * many asks wait on HQ at once: one beyond them is left unanswered without asking.
 *
 * @module ZeropsTicketDoor
 */
import type { ZeropsUserId } from "@t3tools/contracts";
import {
  type MateProjectRole,
  type MateTicketRole,
  PresentedTicket,
  TicketRedeemed,
} from "@t3tools/shared/mateLink";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as ServerConfig from "../config.ts";
import { requestWithMateKey, ZeropsMateKey } from "./ZeropsMateKey.ts";

/** Who HQ lets into the conversation, and the role on the Mate's project HQ read for them. */
export type TicketAdmission =
  | { readonly entry: "operates"; readonly role: MateTicketRole }
  | { readonly entry: "watches"; readonly role: MateProjectRole };

/** What HQ answered the redeem of one presented ticket. */
export type RedeemedTicket =
  | {
      readonly kind: "admitted";
      readonly userId: ZeropsUserId;
      readonly sessionId: string;
      /** The admission HQ read for the person; absent where Zerops left HQ unanswered: it only extends. */
      readonly admission: TicketAdmission | undefined;
      /** How long a connection opened or extended with the ticket may stay open, from `askedAtMs`. */
      readonly grantSeconds: number;
      /** When the Mate asked HQ, before HQ counted the grant: a grant never outlasts HQ's own. */
      readonly askedAtMs: number;
    }
  | { readonly kind: "refused" }
  | { readonly kind: "unanswered" };

export class ZeropsTicketDoor extends Context.Service<
  ZeropsTicketDoor,
  {
    /** Asks HQ once for the admission of `ticket`; one that has not a ticket's form is refused unasked. */
    readonly redeem: (ticket: string) => Effect.Effect<RedeemedTicket>;
  }
>()("t3/zerops/ZeropsTicketDoor") {}

/** How long one redeem waits on HQ. */
const REDEEM_WAIT = Duration.seconds(10);
/** How many redeems wait on HQ at once: a Mate's people reconnecting together, never a stranger's flood. */
const REDEEMS_UNANSWERED_MAX = 64;

const hasTicketForm = Schema.is(PresentedTicket);
const decodeFirstFrame = Schema.decodeUnknownOption(Schema.Struct({ ticket: PresentedTicket }), {
  onExcessProperty: "error",
});
/** The ticket a socket's first frame presents; none where the frame is anything but a ticket. */
export const presentedTicket = (firstFrame: unknown): Option.Option<string> =>
  Option.map(decodeFirstFrame(firstFrame), ({ ticket }) => ticket);

const decodeRedeemed = Schema.decodeUnknownOption(TicketRedeemed);
const decodeRefusal = Schema.decodeUnknownOption(
  Schema.Struct({ code: Schema.Literal("conflict"), reason: Schema.Literal("ticket_refused") }),
);

type Asked =
  | { readonly kind: "admitted"; readonly answer: TicketRedeemed }
  | { readonly kind: "refused" }
  | { readonly kind: "unanswered"; readonly why: string };

const admissionOf = (answer: TicketRedeemed): TicketAdmission | undefined =>
  answer.entry === undefined
    ? undefined
    : answer.entry === "operates"
      ? { entry: "operates", role: answer.role }
      : { entry: "watches", role: answer.role };

export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const httpClient = yield* HttpClient.HttpClient;
  /** The redeems HQ has not answered yet. */
  let unanswered = 0;

  const askHq = (ticket: string): Effect.Effect<Asked> =>
    Effect.gen(function* () {
      const environment = config.zerops;
      if (environment === undefined)
        return { kind: "unanswered", why: "not a Zerops project" } as const;
      return yield* requestWithMateKey(mateKey, (key) =>
        httpClient.execute(
          HttpClientRequest.post(`${environment.hqOrigin}/api/mate/ticket/redeem`).pipe(
            HttpClientRequest.setHeaders({
              authorization: `Project ${key}`,
              accept: "application/json",
            }),
            HttpClientRequest.bodyJsonUnsafe({ ticket }),
          ),
        ),
      ).pipe(
        Effect.flatMap(({ response }): Effect.Effect<Asked, unknown> =>
          response === undefined
            ? Effect.succeed({ kind: "unanswered", why: "no Mate key" })
            : response.status !== 200 && response.status !== 409
              ? Effect.succeed({ kind: "unanswered", why: `status ${response.status}` })
              : response.json.pipe(
                  Effect.map((body): Asked => {
                    if (response.status === 409)
                      return Option.isSome(decodeRefusal(body))
                        ? { kind: "refused" }
                        : { kind: "unanswered", why: "another conflict" };
                    return Option.match(decodeRedeemed(body), {
                      onNone: (): Asked => ({ kind: "unanswered", why: "unreadable answer" }),
                      onSome: (answer): Asked => ({ kind: "admitted", answer }),
                    });
                  }),
                ),
        ),
        Effect.match({
          onFailure: (): Asked => ({ kind: "unanswered", why: "unreachable" }),
          onSuccess: (asked) => asked,
        }),
        Effect.timeoutOrElse({
          duration: REDEEM_WAIT,
          orElse: () => Effect.succeed<Asked>({ kind: "unanswered", why: "timed out" }),
        }),
      );
    });

  const redeem: ZeropsTicketDoor["Service"]["redeem"] = (ticket) =>
    Effect.gen(function* () {
      if (!hasTicketForm(ticket)) return { kind: "refused" } as const;
      if (unanswered >= REDEEMS_UNANSWERED_MAX) {
        yield* Effect.logWarning("zerops ticket door: too many redeems wait on HQ", { unanswered });
        return { kind: "unanswered" } as const;
      }
      unanswered += 1;
      const askedAtMs = yield* Clock.currentTimeMillis;
      const asked = yield* askHq(ticket).pipe(
        Effect.ensuring(Effect.sync(() => (unanswered -= 1))),
      );
      const durationMs = (yield* Clock.currentTimeMillis) - askedAtMs;
      if (asked.kind === "unanswered") {
        yield* Effect.logWarning("zerops ticket door: HQ did not answer a redeem", {
          why: asked.why,
          durationMs,
        });
        return { kind: "unanswered" } as const;
      }
      yield* Effect.logInfo("zerops ticket door: HQ answered a redeem", {
        answer: asked.kind,
        durationMs,
      });
      if (asked.kind === "refused") return { kind: "refused" } as const;
      return {
        kind: "admitted",
        userId: asked.answer.userId,
        sessionId: asked.answer.sessionId,
        admission: admissionOf(asked.answer),
        grantSeconds: asked.answer.grantSeconds,
        askedAtMs,
      } as const;
    });

  return ZeropsTicketDoor.of({ redeem });
});
export const layer = Layer.effect(ZeropsTicketDoor, make);
