/**
 * A design's first page in its card on the project's page (`ProjectDesigns`): the picture kept in
 * this browser under the design's path and commit, nothing read; else, once the page has opened
 * and one card at a time, the design as HQ holds it at that commit, its first page in the list's
 * order (`firstScreenOf`) drawn in the list's unseen frames and kept so. The list's own waiting sheet stands until then.
 */
import { MOTION } from "@t3tools/shared/brand";
import { deviceHeight } from "@t3tools/shared/design/format";
import type { ProjectDesign } from "@t3tools/client-runtime/data/projections/project";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { PictureFrame } from "~/components/ui/picture-frame";
import { useInNearView } from "~/hooks/useInNearView";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { useSavedDesign } from "~/zerops/designs/useSavedDesigns";

import { sheetShapeOf } from "../designs/app/turnDesigns.logic";
import { useCardPicture } from "../designs/panel/cardPictures";
import { firstScreenOf } from "../designs/panel/designFiles";
import { useDesignTailwind } from "../designs/panel/designTailwind";
import { pagePicture } from "../designs/stage/pagePictures";

/** Every card's frame: a desktop page down to its fold; the waiting sheet stands in it already. */
const FRAME_RATIO = 16 / 10;

/**
 * Cards whose design is read now and those waiting their turn: one at a time, in the order they
 * came into sight, once the page has opened.
 */
const turns: string[] = [];
const turnListeners = new Set<() => void>();
const tellTurns = () => {
  for (const listener of turnListeners) listener();
};
let opened = false;
const onOpened = () => {
  if (opened) return;
  opened = true;
  tellTurns();
};
function useTurn(id: string, wants: boolean): boolean {
  useEffect(() => {
    if (!wants) return;
    turns.push(id);
    tellTurns();
    // The page has opened once the browser rests after it is drawn.
    const idle = globalThis.requestIdleCallback ?? ((then: () => void) => setTimeout(then, 200));
    idle(onOpened);
    return () => {
      const at = turns.indexOf(id);
      if (at >= 0) turns.splice(at, 1);
      tellTurns();
    };
  }, [id, wants]);
  return useSyncExternalStore(
    (listener) => {
      turnListeners.add(listener);
      return () => turnListeners.delete(listener);
    },
    () => opened && turns[0] === id,
    () => false,
  );
}

/**
 * A design's first page in its small card's frame, 16:10 from the waiting sheet on: a desktop page
 * across its width from its top, a narrower one (a phone's) centred at the frame's height down to
 * its fold, on the frame's quiet ground. Kept, else drawn when its turn comes.
 */
export function FirstPage(props: { readonly groupId: string; readonly design: ProjectDesign }) {
  const { groupId } = props;
  const { sha } = props.design;
  const { path } = props.design.summary;
  const { ref, near } = useInNearView<HTMLSpanElement>();
  // The design at a commit has one first page: its picture is kept under the two.
  const keptAs = `project-design\u0000${path}\u0000${sha}`;
  const [kept, setKept] = useState<{
    readonly of: string;
    readonly url: string;
    readonly shape: { readonly width: number; readonly height: number };
  } | null>(null);
  const [looked, setLooked] = useState<string | null>(null);
  useEffect(() => {
    if (!near) return;
    let left = false;
    void pagePicture(keptAs).then((memory) => {
      if (left) return;
      setLooked(keptAs);
      if (memory !== null)
        setKept({
          of: keptAs,
          url: URL.createObjectURL(memory.picture),
          shape: {
            width: memory.page.width,
            height: Math.min(memory.height, deviceHeight(memory.page.width)),
          },
        });
    });
    return () => {
      left = true;
    };
  }, [keptAs, near]);
  useEffect(() => {
    if (kept === null) return;
    return () => URL.revokeObjectURL(kept.url);
  }, [kept]);
  const standing = kept !== null && kept.of === keptAs ? kept : null;
  // Not kept: read when its turn comes, and drawn.
  const wants = near && looked === keptAs && standing === null;
  const turn = useTurn(keptAs, wants);
  // Its read is held past its turn while it is in sight: the picture drawn keeps its page's shape.
  const [given, setGiven] = useState<string | null>(null);
  useEffect(() => {
    if (turn) setGiven(keptAs);
  }, [keptAs, turn]);
  const saved = useSavedDesign(
    groupId,
    path,
    turn || (near && given !== null && given === keptAs),
    { commit: sha, choose: firstScreenOf },
  );
  // Its first page in the list's order of its pages (`designScreens`); none for a design without.
  const first = saved.state === "known" ? (saved.page ?? null) : undefined;
  const page = useMemo(() => {
    if (saved.state !== "known" || first == null) return null;
    const text = saved.files.get(first)?.text;
    if (text === undefined) return null;
    const shape = sheetShapeOf(text, first);
    return {
      text,
      pageWidth: shape.width,
      design: { files: saved.files, assets: saved.assets, library: null },
      path,
      shape,
    };
  }, [first, path, saved]);
  const tailwind = useDesignTailwind();
  const { url: drawn, failed } = useCardPicture(page, tailwind, keptAs);
  // Its turn ends once its picture came, or its design could not be read.
  useEffect(() => {
    if (!turn) return;
    if (
      drawn !== null ||
      failed ||
      first === null ||
      saved.state === "none" ||
      saved.state === "failed"
    ) {
      const at = turns.indexOf(keptAs);
      if (at >= 0) turns.splice(at, 1);
      tellTurns();
    }
  }, [drawn, failed, first, keptAs, saved.state, turn]);
  const url = standing?.url ?? drawn;
  const shape = standing?.shape ?? page?.shape ?? null;
  // A page narrower than the frame (a phone's) stands centred at its height, down to its fold.
  const narrow = shape !== null && shape.width / deviceHeight(shape.width) < FRAME_RATIO;
  const still = prefersReducedMotion();
  // The picture standing, and the one coming over it until it has faded in: a picture drawn again
  // (its faces in) never shows the ground between the two.
  const [shown, setShown] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const coming = url !== null && url !== shown ? url : null;
  const place = narrow
    ? {
        className: "absolute inset-y-0 left-1/2 h-full -translate-x-1/2 overflow-hidden",
        style: { aspectRatio: `${String(shape.width)} / ${String(deviceHeight(shape.width))}` },
      }
    : { className: "absolute inset-0 overflow-hidden", style: undefined };
  return (
    <PictureFrame
      className="aspect-[16/10] w-full"
      ref={ref}
      render={<span />}
      size="control"
      // Nothing to draw (no page, or its design could not be read): the quiet ground, no wait.
      waiting={
        url === null &&
        !failed &&
        first !== null &&
        saved.state !== "none" &&
        saved.state !== "failed"
      }
    >
      {shown === null ? null : (
        <span className={place.className} style={place.style}>
          <img alt="" className="w-full" draggable={false} src={shown} />
        </span>
      )}
      {coming === null ? null : (
        <span className={place.className} style={place.style}>
          <img
            alt=""
            className="w-full"
            draggable={false}
            onLoad={() => {
              if (still) setShown(coming);
              else setLoaded(coming);
            }}
            onTransitionEnd={() => setShown(coming)}
            src={coming}
            style={{
              opacity: loaded === coming ? 1 : 0,
              transition: still
                ? undefined
                : `opacity ${String(MOTION.duration.base)}ms ${MOTION.easing.out}`,
            }}
          />
        </span>
      )}
    </PictureFrame>
  );
}
