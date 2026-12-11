/**
 * A Mate as the environment machine opens it
 * (`zeropsio/mate-hq:docs/architecture/identity-and-access.md`, "Opening a Mate"): its descriptor
 * is read at the container's `/mate` base, judged, and a registration made that asks HQ for a
 * ticket on every connection attempt. Nothing is minted and no credential is kept.
 *
 * `servedApp` is passed only by a client that might itself be the bundle a container is serving
 * (the web app, same-origin) — a client with no such notion (mobile) omits it and always gets the
 * plain `/mate` prefix.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { ZeropsMateConnectionRegistration } from "../connection/catalog.ts";
import { ZeropsMateConnectionTarget } from "../connection/model.ts";
import * as EnvironmentRegistry from "../connection/registry.ts";
import { normalizeOrigin, zeropsMateBaseUrl } from "./candidates.ts";
import { diagnosticFailure, mateDiagnostics, type IdentityExchangeReason } from "./diagnostics.ts";
import type { ReadMateDescriptor } from "./environments/descriptor.ts";
import type { DescriptorFacts, ExchangeFailure } from "./environments/environmentMachine.ts";
import { mateServerCompatibility } from "./serverCompatibility.ts";

/** What the person's Connect of a Mate ended in, as the birth's connect loop reads it. */
export type ZeropsIdentityExchangeResult =
  | { readonly _tag: "Success"; readonly environmentId: EnvironmentId }
  | {
      readonly _tag: "Failure";
      readonly error: string;
      /**
       * Whether trying the same connect again, unchanged, might succeed — a
       * transient fault (the descriptor read timed out or the fetch itself
       * failed, an internal error, an uncertain door-mint) rather than a verdict
       * (`ConnectionBlockedError`'s permission/read-only/authentication/
       * unsupported, or anything else the door said no to).
       * The birth's own connect loop (`ZeropsProjectsPage.tsx`) is the only
       * reader; every other caller shows `error` and stops.
       */
      readonly retryable: boolean;
      readonly upgradeRequired?: boolean;
      readonly serverVersion?: string;
    };

// ── The exchange as the environment machine reads it ─────────────────────────────────────────

/** What one exchange at a Mate's door answered, read into the machine's terms (DESIGN §4.4). */
export type ExchangeAnswer<C> =
  | {
      readonly ok: true;
      readonly environmentId: EnvironmentId;
      readonly descriptor: DescriptorFacts;
      /**
       * The facts are the Mate ticket's, its descriptor not read: the Mate's own descriptor (its
       * identity check, its update) is read once its socket opens and enters as `DESCRIPTOR`.
       */
      readonly descriptorAfterLink?: true;
      /** What installing the answer needs; never installed here. */
      readonly credential: C;
    }
  | {
      readonly ok: false;
      readonly failure: ExchangeFailure;
      /** The descriptor the failure was judged on; null when none was read. */
      readonly descriptor: DescriptorFacts | null;
    };

const retryableFailure = (cause: Extract<ExchangeFailure, { class: "retryable" }>["cause"]) =>
  ({ class: "retryable", cause }) as const;

const refusalFailure = (reason: Extract<ExchangeFailure, { class: "refusal" }>["reason"]) =>
  ({ class: "refusal", reason }) as const;

/** The descriptor facts the environment machine reasons on (C6). */
export function descriptorFacts(descriptor: ReadMateDescriptor): DescriptorFacts {
  return {
    environmentId: descriptor.environmentId,
    serverVersion: descriptor.serverVersion,
    update: descriptor.updateEvidence,
    identity: descriptor.zerops?.identity ?? "unknown",
    identityCheckedAt: descriptor.zerops?.identityCheckedAt ?? null,
  };
}

/** What a Mate ticket names of its Mate (`mate-hq:spec/sign-in.md`). */
export interface TicketIdentity {
  readonly origin: string;
  readonly environmentId?: string;
  readonly serverVersion?: string;
  readonly label?: string;
}

/**
 * The descriptor facts a ticket names for the Mate at `containerOrigin`: null unless it names that
 * origin, the environment, the server version and a label. Its identity check and update are not
 * known until the descriptor is read.
 */
function ticketFacts(
  ticket: TicketIdentity | null,
  containerOrigin: string,
): { readonly descriptor: DescriptorFacts; readonly label: string } | null {
  if (ticket === null) return null;
  const { environmentId, serverVersion, label } = ticket;
  if (environmentId === undefined || serverVersion === undefined || label === undefined)
    return null;
  const named = normalizeOrigin(ticket.origin);
  if (named === null || named !== normalizeOrigin(containerOrigin)) return null;
  return {
    descriptor: {
      environmentId: environmentId as EnvironmentId,
      serverVersion,
      update: { read: "pending" },
      identity: "unknown",
      identityCheckedAt: null,
    },
    label,
  };
}

/**
 * One exchange for the environment machine: the Mate's descriptor, judged (DESIGN §4.4), and the
 * registration that opens it through HQ. A Mate that cannot answer for the person
 * (`zerops.identity = "failed"`), runs a server below the client floor or belongs to another
 * project is not registered.
 */
export async function exchangeAtMate(
  deps: {
    /** `/.well-known/t3/environment` at the Mate's base URL. */
    readonly readDescriptor: (httpBaseUrl: string) => Promise<ReadMateDescriptor>;
    /**
     * The Mate ticket asked for this connection: where it names the Mate's environment, server
     * version and label at this origin, the exchange answers from it without reading the
     * descriptor first. A ticket HQ refused answers null here; the attempt hears the refusal.
     */
    readonly ticket?: Promise<TicketIdentity | null>;
  },
  containerOrigin: string,
  options: {
    readonly reason: IdentityExchangeReason;
    readonly orgId: string;
    readonly projectId: string;
    readonly servedApp?: { readonly origin: string; readonly basePath: string };
  },
): Promise<ExchangeAnswer<ZeropsMateConnectionRegistration>> {
  const span = mateDiagnostics.span("identity-exchange", {
    origin: containerOrigin,
    reason: options.reason,
  });
  const fail = (
    failure: ExchangeFailure,
    descriptor: DescriptorFacts | null,
    diagnostic: { readonly code: string } | ReturnType<typeof diagnosticFailure>,
  ): ExchangeAnswer<ZeropsMateConnectionRegistration> => {
    span.end({ outcome: "failure", retryable: failure.class === "retryable", ...diagnostic });
    return { ok: false, failure, descriptor };
  };
  const httpBaseUrl = zeropsMateBaseUrl(containerOrigin, options.servedApp);

  let descriptor: DescriptorFacts;
  let projectId: string | undefined;
  let label: string;
  const ticketed = ticketFacts(
    deps.ticket === undefined ? null : await deps.ticket,
    containerOrigin,
  );
  if (ticketed !== null) {
    // HQ asked this project's Mate for the ticket: its project is the one asked for.
    ({ descriptor, label } = ticketed);
    projectId = options.projectId;
  } else
    try {
      const read = await deps.readDescriptor(httpBaseUrl);
      descriptor = descriptorFacts(read);
      projectId = read.zerops?.projectId;
      label = read.label;
    } catch (cause) {
      return fail(
        retryableFailure({ kind: "descriptor-unreachable" }),
        null,
        diagnosticFailure(cause),
      );
    }
  if (mateServerCompatibility(descriptor.serverVersion) === "too-old") {
    return fail(refusalFailure({ kind: "version" }), descriptor, { code: "server-too-old" });
  }
  if (projectId !== options.projectId) {
    return fail(refusalFailure({ kind: "project-mismatch" }), descriptor, {
      code: "project-mismatch",
    });
  }
  if (descriptor.identity === "failed") {
    return fail(retryableFailure({ kind: "identity-failed" }), descriptor, {
      code: "identity-failed",
    });
  }
  span.end({ outcome: "success" });
  return {
    ok: true,
    environmentId: descriptor.environmentId,
    descriptor,
    ...(ticketed === null ? {} : { descriptorAfterLink: true as const }),
    credential: new ZeropsMateConnectionRegistration({
      target: new ZeropsMateConnectionTarget({
        environmentId: descriptor.environmentId,
        label,
        orgId: options.orgId,
        projectId: options.projectId,
        httpBaseUrl,
      }),
    }),
  };
}

/**
 * Installs a registration the environment machine accepted. A Mate already registered at the same
 * place keeps its supervisor and its shell; anything else is registered.
 */
export const installMateRegistration = Effect.fn("zerops.identityExchange.installMateRegistration")(
  function* (registration: ZeropsMateConnectionRegistration) {
    const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
    const held = (yield* SubscriptionRef.get(registry.entries)).get(
      registration.target.environmentId,
    );
    const same =
      held?.target._tag === "ZeropsMateConnectionTarget" &&
      held.target.orgId === registration.target.orgId &&
      held.target.projectId === registration.target.projectId &&
      held.target.httpBaseUrl === registration.target.httpBaseUrl;
    if (!same) yield* registry.register(registration);
  },
);
