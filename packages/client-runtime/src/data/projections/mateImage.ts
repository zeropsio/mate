import {
  mateImageId,
  mateImageScope,
  mateImageReferenceId,
  mateImageSizeKey,
  type MateImageReference,
  type MateImageKey,
  type MateImageValue,
} from "../families/mateImage.ts";
import type { Projection, ProjectionReads } from "../store.ts";

export type MateImageRead =
  | { readonly kind: "unknown" }
  | { readonly kind: "reading" }
  | {
      readonly kind: "ready";
      readonly blob: Blob;
      readonly digest?: string;
      readonly dimensions?: MateImageValue["dimensions"];
      readonly occurrence?: MateImageValue["occurrence"];
    }
  | {
      readonly kind: "failed";
      readonly reason: string;
      readonly originalAvailable: boolean;
      readonly retryable: boolean;
    };
export const mateImage: Projection<MateImageKey, MateImageRead> = {
  name: "mateImage",
  keyOf: mateImageId,
  derive: (read, key) => {
    const fact = read.fact("mateImage", mateImageId(key));
    const stream = read.stream(mateImageScope(key));
    if (
      stream.fault?.outcome === "access-unverified" ||
      stream.fault?.outcome === "authoritative-denial"
    )
      return {
        kind: "failed",
        reason: stream.fault.message,
        originalAvailable: false,
        retryable: false,
      };
    if (fact.kind === "withheld")
      return {
        kind: "failed",
        reason: stream.fault?.message ?? "Access could not be verified.",
        originalAvailable: false,
        retryable: false,
      };
    if (fact.kind === "known")
      return fact.value.blob !== null
        ? {
            kind: "ready",
            blob: fact.value.blob,
            ...(fact.value.digest === undefined ? {} : { digest: fact.value.digest }),
            ...(fact.value.dimensions ? { dimensions: fact.value.dimensions } : {}),
            ...(fact.value.occurrence === undefined ? {} : { occurrence: fact.value.occurrence }),
          }
        : {
            kind: "failed",
            reason: fact.value.failure ?? "Preview unavailable",
            originalAvailable: fact.value.occurrence?.original.status === "ready",
            retryable: false,
          };
    if (stream.fault)
      return {
        kind: "failed",
        reason: stream.fault.message,
        originalAvailable: false,
        retryable: stream.fault.outcome === "transient",
      };
    if (["connecting", "baselining", "recovering", "reauthenticating"].includes(stream.phase))
      return { kind: "reading" };
    return { kind: "unknown" };
  },
  equals: (a, b) =>
    a.kind === b.kind &&
    (a.kind === "ready" && b.kind === "ready"
      ? a.blob === b.blob &&
        a.digest === b.digest &&
        a.dimensions?.width === b.dimensions?.width &&
        a.dimensions?.height === b.dimensions?.height
      : a.kind === "failed" && b.kind === "failed"
        ? a.reason === b.reason &&
          a.originalAvailable === b.originalAvailable &&
          a.retryable === b.retryable
        : true),
};

/** A retained, authorized preview remains visible while the selected original loads. */
export const mateImagePreview: Projection<MateImageReference, MateImageRead> = {
  name: "mateImagePreview",
  keyOf: mateImageReferenceId,
  derive: (read, reference) => {
    for (const id of read.index("mateImageReference", mateImageReferenceId(reference))) {
      const fact = read.fact("mateImage", id);
      if (
        fact.kind === "known" &&
        read.fault(fact.scope)?.outcome !== "access-unverified" &&
        read.fault(fact.scope)?.outcome !== "authoritative-denial" &&
        fact.value.blob !== null &&
        !decodeURIComponent(id).includes('"rendition":"original"')
      )
        return {
          kind: "ready",
          blob: fact.value.blob,
          ...(fact.value.digest === undefined ? {} : { digest: fact.value.digest }),
          ...(fact.value.dimensions ? { dimensions: fact.value.dimensions } : {}),
        };
    }
    return { kind: "unknown" };
  },
  equals: mateImage.equals,
};

/**
 * A picture's size as its Mate read it, from any read of it the account holds: its size alone, a
 * rendition (each carries its original's size) or its occurrence.
 */
function observedSize(
  read: ProjectionReads,
  reference: MateImageReference,
): { readonly width: number; readonly height: number } | undefined {
  for (const id of read.index("mateImageReference", mateImageReferenceId(reference))) {
    const fact = read.fact("mateImage", id);
    if (
      fact.kind !== "known" ||
      ["access-unverified", "authoritative-denial"].includes(read.fault(fact.scope)?.outcome ?? "")
    )
      continue;
    const original = fact.value.occurrence?.original;
    const dimensions =
      fact.value.dimensions ??
      (original?.status === "ready" && original.width && original.height
        ? { width: original.width, height: original.height }
        : undefined);
    if (dimensions) return dimensions;
  }
  return undefined;
}

/** Dimensions already observed by the representation adapter; this read creates no byte demand. */
export const mateImageDimensions: Projection<
  ReadonlyArray<MateImageReference>,
  ReadonlyMap<string, { readonly width: number; readonly height: number }>
> = {
  name: "mateImageDimensions",
  keyOf: (references) => JSON.stringify(references),
  derive: (read, references) => {
    const result = new Map<string, { readonly width: number; readonly height: number }>();
    for (const reference of references) {
      if (reference.resource._tag !== "attachment") continue;
      const dimensions = observedSize(read, reference);
      if (dimensions) result.set(reference.resource.attachmentId, dimensions);
    }
    return result;
  },
  equals: (a, b) =>
    a.size === b.size &&
    [...a].every(
      ([id, size]) => b.get(id)?.width === size.width && b.get(id)?.height === size.height,
    ),
};

export type MateImageSizeRead =
  /** Its size is being read, or is yet to be asked. */
  | { readonly kind: "reading" }
  | { readonly kind: "known"; readonly width: number; readonly height: number }
  /** Its Mate answered without a size (its header holds none), or refused to answer. */
  | { readonly kind: "none" };

/**
 * A picture's size before its bytes (`mateImageSizeKey`): what a text holding its room stands at
 * from its first paint. Until its read answers it reads as `reading`, so a reader drawn before it
 * demanded it already waits for it.
 */
export const mateImageSize: Projection<MateImageReference, MateImageSizeRead> = {
  name: "mateImageSize",
  keyOf: mateImageReferenceId,
  derive: (read, reference) => {
    const dimensions = observedSize(read, reference);
    if (dimensions) return { kind: "known", width: dimensions.width, height: dimensions.height };
    const key = mateImageSizeKey(reference);
    const fact = read.fact("mateImage", mateImageId(key));
    // A Mate still coming up is asked again (the stream's own retry): its size is still read.
    const fault = read.fault(mateImageScope(key));
    return fact.kind !== "unknown" || (fault !== null && fault.outcome !== "transient")
      ? { kind: "none" }
      : { kind: "reading" };
  },
  equals: (a, b) =>
    a.kind === b.kind &&
    (a.kind !== "known" || (b.kind === "known" && a.width === b.width && a.height === b.height)),
};
