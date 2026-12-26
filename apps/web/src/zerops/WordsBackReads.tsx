/**
 * The host of the reads of pictures and files going back to a composer (`putWordsBack`), mounted
 * for as long as the account is open: apart from `MateImages`, so a surface that only draws
 * pictures never reaches the composer's draft.
 */
import { useEffect, useRef } from "react";

import { letGoOfTakenRefusals } from "../refusedSends";
import { useMateImage } from "../assets/MateImages";
import {
  landWordsBack,
  useWordsBackReadStore,
  wordsBackReadEnd,
  type WordsBackRead as WordsBackReadEntry,
} from "../composerWordsBack";

/**
 * Reads each one again from the Mate that holds it, whichever view is shown: each lands in place
 * of its label in its draft once read, or failed for good (a transient fault is retried by the
 * reads' own supervisor).
 */
export function WordsBackReads() {
  const reads = useWordsBackReadStore((state) => state.reads);
  useEffect(letGoOfTakenRefusals, []);
  return reads.map((read) => <WordsBackLanding key={read.id} read={read} />);
}

function WordsBackLanding(props: { readonly read: WordsBackReadEntry }) {
  const { read } = props;
  const copy = useMateImage({
    environmentId: read.environmentId,
    resource: read.resource,
    rendition: "original",
  }).read;
  const original = useMateImage(
    read.original === undefined
      ? null
      : {
          environmentId: read.environmentId,
          resource: read.original.resource,
          rendition: "original",
        },
  ).read;
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current) return;
    const file = wordsBackReadEnd(copy, read);
    const kept = read.original === undefined ? null : wordsBackReadEnd(original, read.original);
    if (file === undefined || kept === undefined) return;
    landed.current = true;
    void landWordsBack(read, file, kept);
  }, [copy, original, read]);
  return null;
}
