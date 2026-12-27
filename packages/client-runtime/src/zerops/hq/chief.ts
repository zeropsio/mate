/**
 * A person's Chief and the decisions on its proposals, as HQ keeps them (mate-hq
 * `spec/protocol.md`, "Chief"), through the client's HQ session (`client.ts`).
 *
 * - `PUT /api/chief {projectId}` → HQ registers the project as the reader's own Chief, or moves
 *   their Chief there, and answers the registration it holds. It carries no key, so a set-up that
 *   lost its answer simply asks again.
 * - `GET /api/proposals?ids=…` → the decisions HQ holds of those proposals, at most
 *   {@link PROPOSAL_IDS_PER_READ} per call.
 * - `PUT /api/proposals/:id` → one decision, then once how an approval ended: `decision` is
 *   written once, `outcome` once after `approved`, and anything else is HQ's `409`.
 * - `POST /api/reveals` → `204` once HQ recorded, in the organization's activity, that the person
 *   was shown a hidden value. The project ID is the activity entry's subject.
 * - `POST /api/vault/offers {projectId, editable}` → for each Zerops Vault id the client names with
 *   its editability, whether HQ offers the viewer editing it and showing its hidden value, read
 *   {@link VAULT_OFFER_IDS_PER_READ} ids at a time.
 *
 * @module hq/chief
 */
import * as Schema from "effect/Schema";

import type { HqAnswer } from "./client.ts";

/** The reader's own Chief: its project, and since when HQ holds it. */
export const HqChief = Schema.Struct({ projectId: Schema.NonEmptyString, since: Schema.String });
export type HqChief = typeof HqChief.Type;

/** What registering a Chief answers. */
const HqChiefRegistration = Schema.Struct({ chief: HqChief });
type HqChiefRegistration = typeof HqChiefRegistration.Type;

/** One proposal's decision as HQ holds it. */
export const HqProposalDecision = Schema.Struct({
  id: Schema.NonEmptyString,
  projectId: Schema.String,
  decision: Schema.Literals(["approved", "declined"]),
  outcome: Schema.NullOr(Schema.Literals(["done", "failed"])),
  words: Schema.NullOr(Schema.String),
  by: Schema.String,
  at: Schema.String,
  /** The operation carrying out this approval, on a read: what its card's Continue and End act on. */
  operation: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.NonEmptyString }))),
});
export type HqProposalDecision = typeof HqProposalDecision.Type;

const DecisionsAnswer = Schema.Struct({ decisions: Schema.Array(HqProposalDecision) });

/** What a write of a decision says: the decision first, then how an approved one ended. */
export interface HqProposalDecisionWrite {
  /** The project of the conversation the card is in. */
  readonly projectId: string;
  readonly kind?: string;
  readonly decision: "approved" | "declined";
  readonly outcome?: "done" | "failed";
  /** A failed approval's reason, in the platform's words. */
  readonly words?: string;
}

/** A hidden value the person was shown, as HQ records it: where it lives and its name. */
export interface HqRevealRecord {
  readonly projectId: string;
  /** The service's hostname, for a service's own value. */
  readonly service?: string;
  readonly key: string;
}

/** What HQ offers the viewer on one Vault id: editing it, and showing its hidden value. */
export const HqVaultOffer = Schema.Struct({ edit: Schema.Boolean, reveal: Schema.Boolean });
export type HqVaultOffer = typeof HqVaultOffer.Type;

const VaultOffersAnswer = Schema.Struct({ values: Schema.Record(Schema.String, HqVaultOffer) });

/** How many ids one offers read names: 2,000 ids of 128 characters stay within HQ's 512 KiB body. */
const VAULT_OFFER_IDS_PER_READ = 2000;

/** How many proposals one read names: HQ refuses more. */
const PROPOSAL_IDS_PER_READ = 100;

export interface HqChiefCalls {
  readonly setChief: (projectId: string) => Promise<HqChiefRegistration>;
  /** Every decision HQ holds of `ids`, read {@link PROPOSAL_IDS_PER_READ} at a time. */
  readonly proposalDecisions: (
    ids: ReadonlyArray<string>,
    signal?: AbortSignal,
  ) => Promise<ReadonlyArray<HqProposalDecision>>;
  readonly decideProposal: (
    id: string,
    write: HqProposalDecisionWrite,
  ) => Promise<HqProposalDecision>;
  /** Records that the person was shown a hidden value; resolves once HQ kept the record. */
  readonly recordReveal: (reveal: HqRevealRecord) => Promise<void>;
  /** Records that the person changes the project's Vault, naming no value; resolves once HQ kept it. */
  readonly recordVaultChange: (projectId: string) => Promise<void>;
  /** HQ's offers for each id of `editable`, which maps a Vault id to its editability. */
  readonly vaultOffers: (
    projectId: string,
    editable: Readonly<Record<string, boolean>>,
    signal?: AbortSignal,
  ) => Promise<Readonly<Record<string, HqVaultOffer>>>;
}

/** The client's session call (`makeHqApi`'s `authorized`) and its schema read (`decoded`). */
interface HqChiefTransport {
  readonly authorized: (path: string, init?: RequestInit, write?: boolean) => Promise<HqAnswer>;
  readonly decoded: <S extends Schema.Decoder<unknown>>(
    schema: S,
    what: string,
  ) => (answer: HqAnswer) => Promise<S["Type"]>;
}

export function makeChiefCalls({ authorized, decoded }: HqChiefTransport): HqChiefCalls {
  const readRegistration = decoded(HqChiefRegistration, "Chief's registration");
  const readDecisions = decoded(DecisionsAnswer, "Chief's decisions");
  const readDecision = decoded(HqProposalDecision, "a decision on a proposal");
  const readOffers = decoded(VaultOffersAnswer, "the Vault's offers");
  /** Only HQ's `204` is a receipt: a page some proxy answers in its place is `200` too. */
  const receipt = async (path: string, body: object) => {
    const { status } = await authorized(path, { method: "POST", body: JSON.stringify(body) }, true);
    if (status !== 204)
      throw new Error(`POST ${path} answered ${status} instead of 204: nothing recorded`);
  };
  return {
    setChief: async (projectId) =>
      readRegistration(
        await authorized(
          "/api/chief",
          { method: "PUT", body: JSON.stringify({ projectId }) },
          true,
        ),
      ),
    proposalDecisions: async (ids, signal) => {
      const unique = [...new Set(ids)];
      const batches: string[][] = [];
      for (let start = 0; start < unique.length; start += PROPOSAL_IDS_PER_READ)
        batches.push(unique.slice(start, start + PROPOSAL_IDS_PER_READ));
      const answers = await Promise.all(
        batches.map(async (batch) => {
          const search = new URLSearchParams({ ids: batch.join(",") }).toString();
          return (
            await readDecisions(
              await authorized(`/api/proposals?${search}`, signal === undefined ? {} : { signal }),
            )
          ).decisions;
        }),
      );
      return answers.flat();
    },
    decideProposal: async (id, write) =>
      readDecision(
        await authorized(
          `/api/proposals/${encodeURIComponent(id)}`,
          { method: "PUT", body: JSON.stringify(write) },
          true,
        ),
      ),
    recordReveal: (reveal) => receipt("/api/reveals", reveal),
    recordVaultChange: (projectId) => receipt("/api/vault/changes", { projectId }),
    vaultOffers: async (projectId, editable, signal) => {
      const entries = Object.entries(editable);
      const batches: Array<Record<string, boolean>> = [];
      for (let start = 0; start < entries.length; start += VAULT_OFFER_IDS_PER_READ)
        batches.push(Object.fromEntries(entries.slice(start, start + VAULT_OFFER_IDS_PER_READ)));
      const answers = await Promise.all(
        batches.map(
          async (batch) =>
            (
              await readOffers(
                await authorized("/api/vault/offers", {
                  method: "POST",
                  body: JSON.stringify({ projectId, editable: batch }),
                  ...(signal === undefined ? {} : { signal }),
                }),
              )
            ).values,
        ),
      );
      return Object.assign({}, ...answers);
    },
  };
}
