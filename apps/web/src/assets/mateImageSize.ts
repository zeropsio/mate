import { useAtomValue } from "@effect/atom-react";
import {
  mateImageSize,
  mateImageSizeKey,
  parseMateImageSource,
  type MateImageReference,
  type MateImageSizeRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useContext, useEffect } from "react";
import { MateImagesContext } from "./MateImages";

const NO_SIZE = Atom.make<MateImageSizeRead>({ kind: "none" });
/**
 * The size of the picture at `source` (a Mate's picture, `mate-image:`) as its Mate reads it from
 * the file's header, asked while the picture is drawn and its size unknown: its box from its first
 * paint, before any of its bytes, which are asked only near the view. Far rows a list draws learn
 * theirs too, so a reader scrolling to them finds them at their shape. Any other picture, or one
 * drawn without the account's images, reads as `none`.
 */
export function useMateImageSize(source: string | undefined): MateImageSizeRead {
  const context = useContext(MateImagesContext);
  const reference = parseMateImageSource(source);
  const identity = reference === null ? null : JSON.stringify(reference);
  const size = useAtomValue(
    reference === null || context === null
      ? NO_SIZE
      : context.store.data.project(mateImageSize, reference),
  );
  const reading = size.kind === "reading";
  useEffect(() => {
    if (context === null || identity === null || !reading) return;
    return context.images.demand(mateImageSizeKey(JSON.parse(identity) as MateImageReference));
  }, [context, identity, reading]);
  return size;
}
