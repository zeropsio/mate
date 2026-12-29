/**
 * What has been said on one change, as HQ keeps it (SPEC §3.2a): the `discussion` scope HQ keeps
 * per change, demanded only while a review of it is drawn. Its one record, `<repo>:<number>`,
 * holds the change's comments, oldest first. An Accepted version uses its own scope and record,
 * `<repo>:<number>:<version>`.
 *
 * @module data/families/hqDiscussion
 */
import {
  HqChangeComment,
  HqAcceptedVersionNumber,
  type ChangeLink,
} from "@t3tools/shared/hqChanges";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { DetailDemand } from "../demand.ts";
import type { ScopeKey } from "../model.ts";
import { entriesOf } from "../../zerops/hq/lists.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

interface HqDiscussionValue {
  readonly comments: ReadonlyArray<HqChangeComment>;
  /** How many comments HQ sent that this build could not read; absent when none. */
  readonly unread?: number;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqDiscussion: HqDiscussionValue;
  }
}

const decodeDiscussion = Schema.decodeUnknownOption(
  Schema.Struct({ comments: Schema.Array(Schema.Unknown) }),
);
const readComments = entriesOf("comments", HqChangeComment);
type DiscussionLink = ChangeLink & { readonly version?: number };
const decodeOwner = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Tuple([Schema.String, Schema.Int, Schema.optionalKey(HqAcceptedVersionNumber)]),
  ),
);

/** The id a change's conversation is held under: its application and number. */
export const discussionId = (link: DiscussionLink): string =>
  JSON.stringify([link.appId, link.number, ...(link.version === undefined ? [] : [link.version])]);

/** The change a conversation's id names; `null` for one that names none. */
function discussionLink(id: string): DiscussionLink | null {
  const owner = Option.getOrNull(decodeOwner(id));
  if (owner === null) return null;
  const [appId, number, version] = owner;
  return { appId, number, ...(version === undefined ? {} : { version }) };
}

const recordKey = (link: DiscussionLink) =>
  `${String(link.number)}${link.version === undefined ? "" : `:${link.version}`}`;

export const hqDiscussionFamily: FamilySpec<"hqDiscussion"> = {
  family: "hqDiscussion",
  authority: "hq",
  scope: { source: "hq", suffix: "hq-discussions", leaving: "removed", demand: "detail" },
  hq: {
    scope: "discussion",
    idOf: (key, owner) => {
      const link = owner.ownerId === null ? null : discussionLink(owner.ownerId);
      return link !== null && key === recordKey(link) ? owner.ownerId : null;
    },
    keyOf: (id) => {
      const link = discussionLink(id);
      return link === null ? id : recordKey(link);
    },
    decode: (raw) => {
      const sent = Option.getOrNull(decodeDiscussion(raw));
      if (sent === null) return null;
      const { entries, unread } = readComments(sent.comments);
      return { comments: entries, ...(unread.length === 0 ? {} : { unread: unread.length }) };
    },
    wireScope: (ownerId) => {
      const link = discussionLink(ownerId);
      if (link === null) throw new Error(`No change is named by ${ownerId}.`);
      return { kind: "discussion", ...link };
    },
  },
};

/** The demand that holds one change's conversation while it is drawn. */
export const discussionDemand = (link: DiscussionLink): DetailDemand => ({
  family: hqDiscussionFamily.family,
  ownerId: discussionId(link),
});

/** One change's conversation scope under the organization's HQ link. */
export const hqDiscussionScope = (orgId: string, link: DiscussionLink): ScopeKey =>
  scopeOf(hqDiscussionFamily, orgId, discussionId(link));
