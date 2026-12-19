/**
 * The organization's tier tags row (Settings → Zerops): what it shows and offers from the account's
 * read of the setting and the viewer's role. Pure.
 */
import type { OrgTierTagsRead } from "@t3tools/client-runtime/data";
import type { HqTierTags, HqTierTagsRequest } from "@t3tools/shared/hqTierTags";

export const TIER_TAGS_NOT_ADMIN = "Organization admins and the owner can change this.";

export type TierTagsRow =
  | { readonly kind: "reading" }
  | { readonly kind: "failed"; readonly words: string }
  | {
      readonly kind: "shown";
      readonly tags: HqTierTags;
      /** The viewer is an Owner or Admin, who keeps this setting. */
      readonly keeper: boolean;
      /** The viewer may keep a change, and none of theirs is on its way. */
      readonly editable: boolean;
      readonly saving: boolean;
      /** Why it is read-only, that the read is old, or how the last write ended; `null` for none. */
      readonly note: string | null;
      readonly alert: string | null;
    };

export function tierTagsRow(read: OrgTierTagsRead, admin: boolean): TierTagsRow {
  const { tags, action } = read;
  if (tags.state === "failed") return { kind: "failed", words: tags.words };
  if (tags.state !== "known") return { kind: "reading" };
  const saving = action.kind === "working";
  return {
    kind: "shown",
    tags: tags.tags,
    keeper: admin,
    editable: admin && !saving,
    saving,
    note: !admin
      ? `${tags.tags.auto ? "On" : "Off"} · ${TIER_TAGS_NOT_ADMIN}`
      : tags.stale
        ? "HQ is not answering right now: this is what it said before."
        : null,
    alert: action.kind === "failed" || action.kind === "unresolved" ? action.words : null,
  };
}

export type TierTagsShown = Extract<TierTagsRow, { readonly kind: "shown" }>;

/**
 * What Save keeps for `draft`'s words: `null` while they say what HQ holds, else the request, or
 * why HQ would refuse it (`tierWords` in mate-hq `internal/structure/tier_tags.go`: each trimmed 1
 * to 50 characters, never `mate` or `chief`, the two different ignoring case). This build's pinned
 * HQ recordings predate those refusals, so they are said here before a Save is offered.
 */
export function tierWordsRequest(
  held: HqTierTags,
  draft: { readonly stage: string; readonly production: string },
): { readonly request: HqTierTagsRequest } | { readonly problem: string } | null {
  const stage = draft.stage.trim();
  const production = draft.production.trim();
  if (stage === held.stage && production === held.production) return null;
  const length = (word: string) => [...word].length;
  if (length(stage) < 1 || length(stage) > 50)
    return { problem: "The stage tag needs 1 to 50 characters." };
  if (length(production) < 1 || length(production) > 50)
    return { problem: "The production tag needs 1 to 50 characters." };
  if ([stage, production].some((word) => RESERVED.has(word.toLowerCase())))
    return { problem: '"mate" and "chief" are tags Mate reads itself. Choose another word.' };
  if (stage.toLowerCase() === production.toLowerCase())
    return { problem: "Stage and production need different tags." };
  return { request: { auto: held.auto, stage, production } };
}

const RESERVED = new Set(["mate", "chief"]);
