/**
 * What a press on a change's draft opens: the draft's own tab where the conversation's panel draws
 * one, else the draft's public address as a site's tab. One answer for a link in the conversation
 * and for the review sheet's press. Pure.
 */
import { isBrowsableUrl, type MatePart } from "@t3tools/client-runtime/zerops/mateParts";

/** The public address a draft's copy answers at now, by the service its site's tab goes by. */
export interface DraftSite {
  readonly service: string;
  readonly url: string;
}

/**
 * A draft's address by the rule Sites open it (`mateParts`): its copy's own (`service`, a lease's
 * alias or a dev service), or the page of it a link names. Undefined where none answers there.
 */
export function draftSite(
  parts: ReadonlyArray<Pick<MatePart, "dev">>,
  at: { readonly service: string } | { readonly url: string },
): DraftSite | undefined {
  const entries = parts
    .flatMap((part) => part.dev)
    .flatMap(({ service, url, otherAddresses }) =>
      url === undefined ? [] : [{ service, url, urls: [url, ...otherAddresses.map((o) => o.url)] }],
    );
  if ("service" in at) {
    const entry = entries.find((each) => each.service === at.service);
    return entry === undefined ? undefined : { service: entry.service, url: entry.url };
  }
  if (!isBrowsableUrl(at.url)) return undefined;
  const { host } = new URL(at.url);
  const entry = entries.find((each) => each.urls.some((url) => new URL(url).host === host));
  return entry === undefined ? undefined : { service: entry.service, url: at.url };
}

interface DraftChangeRef {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
}

/** Which of the two surfaces a draft's press may open the panel draws for the person. */
export type DrawsDraft = (
  surface: { readonly kind: "draft" } | { readonly kind: "browser"; readonly url: string },
) => boolean;

export type DraftOpening =
  | { readonly kind: "draft"; readonly change: DraftChangeRef }
  | { readonly kind: "site"; readonly site: DraftSite };

/** Undefined where the press opens nothing: it is words, or absent. */
export function draftOpening(
  draws: DrawsDraft,
  change: DraftChangeRef,
  site: DraftSite | undefined,
): DraftOpening | undefined {
  if (draws({ kind: "draft" })) return { kind: "draft", change };
  return site !== undefined && draws({ kind: "browser", url: site.url })
    ? { kind: "site", site }
    : undefined;
}
