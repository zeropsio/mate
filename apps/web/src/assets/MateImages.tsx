import { useAtomValue } from "@effect/atom-react";
import {
  type makeMateImages,
  mateImage,
  parseMateImageSource,
  mateImagePreview,
  mateImageDimensions,
  type MateImageReference,
  type AccountStore,
  type MateImageKey,
  type MateImageRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState } from "react";
import type { imagePresentationsOf } from "./imagePresentation";

export const MateImagesContext = createContext<{
  readonly store: AccountStore;
  readonly images: ReturnType<typeof makeMateImages>;
  readonly presentations: ReturnType<typeof imagePresentationsOf>;
} | null>(null);
const UNKNOWN = Atom.make<MateImageRead>({ kind: "unknown" });

export function useMateImage(key: MateImageKey | null, reference: MateImageReference | null = key) {
  const context = useContext(MateImagesContext);
  const identity = key === null ? null : JSON.stringify(key);
  const read = useAtomValue(
    key === null || context === null ? UNKNOWN : context.store.data.project(mateImage, key),
  );
  useEffect(() => {
    if (context === null || identity === null) return;
    return context.images.demand(JSON.parse(identity) as MateImageKey);
  }, [context, identity]);
  const preview = useAtomValue(
    reference === null || context === null
      ? UNKNOWN
      : context.store.data.project(mateImagePreview, reference),
  );
  const held =
    read.kind === "ready"
      ? read
      : preview.kind === "ready" && read.kind !== "failed"
        ? preview
        : null;
  const presentation =
    held !== null && reference !== null
      ? context?.presentations.get(reference.environmentId, held.blob, held.digest)
      : undefined;
  const originalUrl = read.kind === "ready" ? presentation?.url : undefined;
  const previewPresentation =
    preview.kind === "ready" && reference !== null
      ? context?.presentations.get(reference.environmentId, preview.blob, preview.digest)
      : undefined;
  const previewUrl = previewPresentation?.url;
  return {
    read,
    retry: () => {
      if (key !== null) context?.images.retry(key);
    },
    loadingOriginal: key?.rendition === "original" && read.kind !== "ready",
    url: presentation?.url ?? (key?.rendition === "original" ? previewUrl : undefined),
    presentation: presentation ?? (key?.rendition === "original" ? previewPresentation : undefined),
    originalUrl,
    previewUrl,
    dimensions:
      read.kind === "ready"
        ? read.dimensions
        : preview.kind === "ready"
          ? preview.dimensions
          : undefined,
  };
}

/** A deliberate image-open intent owns original demand until leave, blur or unmount. */
export function useImageIntent(source?: string) {
  const context = useContext(MateImagesContext);
  const held = useRef<{ readonly id: string; readonly release: () => void } | null>(null);
  const release = () => {
    held.current?.release();
    held.current = null;
  };
  useEffect(() => release, [context]);
  const start = (event: { readonly currentTarget: HTMLElement }) => {
    const image = event.currentTarget.querySelector<HTMLElement>("[data-image-src]");
    const reference = parseMateImageSource(source ?? image?.dataset.imageSrc);
    if (reference === null || context === null) return;
    const key = { ...reference, rendition: "original" as const };
    const id = JSON.stringify(key);
    if (held.current?.id === id) return;
    release();
    held.current = { id, release: context.images.demand(key) };
  };
  return {
    onPointerEnter: start,
    onFocus: start,
    onPointerDown: start,
    onPointerLeave: (event: { readonly currentTarget: HTMLElement }) => {
      if (!event.currentTarget.matches(":focus-within")) release();
    },
    onBlur: (event: { readonly currentTarget: HTMLElement }) => {
      if (!event.currentTarget.matches(":hover")) release();
    },
  };
}

const NO_DIMENSIONS = Atom.make<
  ReadonlyMap<string, { readonly width: number; readonly height: number }>
>(new Map());
export function useMateImageDimensions(references: ReadonlyArray<MateImageReference>) {
  const context = useContext(MateImagesContext);
  return useAtomValue(
    context === null ? NO_DIMENSIONS : context.store.data.project(mateImageDimensions, references),
  );
}

type StoredKey = NonNullable<Parameters<typeof useMateImage>[0]>;

/** A stored picture or file to read again: its name and type, and where the Mate holds it. */
export interface StoredAttachment {
  readonly name: string;
  readonly mimeType: string;
  readonly resource: StoredKey["resource"];
}

/**
 * The pictures and files of messages taken back to the composer, read again from the Mate that
 * holds them, so the composer attaches them anew as a drop would (a stored attachment is its
 * message's; a send claims only fresh uploads). Renders nothing; once each is read or failed, it
 * hands the files over in their order with the names of those it could not read.
 */
export function StoredAttachmentsReader(props: {
  readonly environmentId: StoredKey["environmentId"];
  readonly attachments: ReadonlyArray<StoredAttachment>;
  readonly onRead: (files: File[], lost: string[]) => void;
}) {
  const [reads, setReads] = useState<ReadonlyMap<StoredAttachment, File | null>>(new Map());
  const settled = useEffectEvent(() => {
    if (props.attachments.some((attachment) => !reads.has(attachment))) return;
    const files: File[] = [];
    const lost: string[] = [];
    for (const attachment of props.attachments) {
      const file = reads.get(attachment);
      if (file) files.push(file);
      else lost.push(attachment.name);
    }
    props.onRead(files, lost);
  });
  useEffect(() => settled(), [reads, props.attachments]);
  return props.attachments.map((attachment, index) => (
    <StoredAttachmentBytes
      key={String(index)}
      environmentId={props.environmentId}
      attachment={attachment}
      onSettled={(file) =>
        setReads((held) => (held.has(attachment) ? held : new Map(held).set(attachment, file)))
      }
    />
  ));
}

function StoredAttachmentBytes(props: {
  readonly environmentId: StoredKey["environmentId"];
  readonly attachment: StoredAttachment;
  readonly onSettled: (file: File | null) => void;
}) {
  const { read } = useMateImage({
    environmentId: props.environmentId,
    resource: props.attachment.resource,
    rendition: "original",
  });
  const settle = useEffectEvent((value: typeof read) => {
    if (value.kind === "ready")
      props.onSettled(
        new File([value.blob], props.attachment.name, {
          type: value.blob.type || props.attachment.mimeType,
        }),
      );
    else if (value.kind === "failed") props.onSettled(null);
  });
  useEffect(() => settle(read), [read]);
  return null;
}
