/**
 * The pages a change is reviewed by on the canvas: each page its card offers to open of a part it
 * changed (its front door where it changed none a person opens), as the change makes it and as it
 * is now. "As the change makes it" is the address its card's Open opens; "now" is the same path of
 * the same part where its Mate's merged app runs it, else on Stage (`liveAt`). Nothing is guessed:
 * a part nothing runs merged has no "now", and its pages stand alone.
 */
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { addressAtUrl } from "@t3tools/client-runtime/zerops/addressFirst";
import type { ChangeCardLinks } from "@t3tools/client-runtime/zerops/changeSites";

import { liveAt, liveCopyWords, serviceOf, type LiveSize } from "../app/livePage.logic";

/** How one side of a page stands: running at an address, asleep until woken, or not running. */
export type ReviewAt =
  | {
      readonly kind: "open";
      readonly url: string;
      /** Its address as the application lists it; none while the list has not named it. */
      readonly address: AppAddress | undefined;
    }
  | {
      readonly kind: "asleep";
      readonly address: AppAddress & { readonly sleep: NonNullable<AppAddress["sleep"]> };
    }
  | { readonly kind: "stopped"; readonly mate: string }
  | { readonly kind: "none" };

/** One side of a page: which copy of the app it is, in the product's words, and how it stands. */
export interface ReviewSide {
  readonly copy: string;
  readonly at: ReviewAt;
}

export interface ReviewPage {
  readonly key: string;
  /** Its part's name on the change's card. */
  readonly name: string;
  /** Its path on its part, as the card opens it. */
  readonly path: string;
  readonly now: ReviewSide;
  readonly change: ReviewSide;
}

export type ReviewSideName = "now" | "change";
/** The sides a page stands at, in their order: alone as the change makes it where nothing runs it merged. */
export const reviewSidesOf = (page: ReviewPage): ReadonlyArray<ReviewSideName> =>
  page.now.at.kind === "none" ? ["change"] : ["now", "change"];
/** The sizes a page is reviewed at, in the order they stand. */
export const REVIEW_SIZES = ["desktop", "phone"] as const satisfies ReadonlyArray<LiveSize>;
export type ReviewSize = (typeof REVIEW_SIZES)[number];

const pathOf = (url: string): string => {
  const parsed = URL.parse(url);
  return parsed === null ? "/" : `${parsed.pathname}${parsed.search}`;
};

/** A change's copy by what the card says of where it runs: "Draft #2", "Preview #2". */
const changeCopy = (place: "draft" | "preview" | "main", number: number): string =>
  liveCopyWords({ kind: place, place, change: { number } });

export function reviewPages(input: {
  readonly links: ChangeCardLinks | undefined;
  readonly number: number;
  /** The application's addresses, every Mate's and place's. */
  readonly addresses: ReadonlyArray<AppAddress>;
  /** The change's Mate: its merged app is "now". */
  readonly mateProjectId: string | undefined;
}): ReadonlyArray<ReviewPage> {
  const { links, addresses } = input;
  // Merged, its parts are main's own: there is no before and after left to stand beside each other.
  if (links === undefined || links.kind !== "copy" || links.place === "main") return [];
  const opened = links.parts.flatMap((part) =>
    part.address === undefined ? [] : [{ ...part, address: part.address }],
  );
  const touched = opened.filter((part) => part.changed);
  // What stands merged: a Mate's own main, then Stage. Never another change's copy.
  const merged = addresses.filter(
    (address) =>
      address.change === undefined && (address.kind === "main" || address.place === "stage"),
  );
  const from =
    input.mateProjectId === undefined
      ? ({ kind: "application" } as const)
      : ({ kind: "conversation", mateProjectId: input.mateProjectId } as const);
  return (touched.length > 0 ? touched : opened.slice(0, 1)).map((part): ReviewPage => {
    const path = pathOf(part.address.url);
    const listed = addressAtUrl(addresses, part.address.url);
    const service = listed?.change?.part ?? listed?.part;
    const now = service === undefined ? null : liveAt(merged, from, serviceOf(service), path);
    return {
      key: part.key,
      name: part.name,
      path,
      now: {
        copy:
          now?.kind === "open" || now?.kind === "asleep"
            ? liveCopyWords(now.address)
            : liveCopyWords({ kind: "main", place: "main" }),
        at: now === null || now.kind === "unknown" ? { kind: "none" } : now,
      },
      change: {
        copy: changeCopy(links.place, input.number),
        at:
          listed?.sleep === undefined
            ? { kind: "open", address: listed, url: part.address.url }
            : { kind: "asleep", address: { ...listed, sleep: listed.sleep } },
      },
    };
  });
}

/** Whether a change's card offers its review on the canvas: it runs a page a person opens. */
export const reviewsOnCanvas = (links: ChangeCardLinks | undefined): boolean =>
  links !== undefined &&
  links.kind === "copy" &&
  links.place !== "main" &&
  links.parts.some((part) => part.address !== undefined);
