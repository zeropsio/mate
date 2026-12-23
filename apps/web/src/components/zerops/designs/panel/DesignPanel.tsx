/**
 * The side panel's Design tab: one design's canvas, or the way in to the Mate's designs. It reads
 * the Mate's designs, turns what the canvas points at into the composer's one design chip, and
 * takes the room while a design is open, the conversation kept beside it.
 */
import { loadDesignStyle } from "@t3tools/shared/design/styles";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { useNowMs } from "~/zerops/useNowMs";
import { useRightPanelStore } from "~/rightPanelStore";

import type { PointedDesign } from "../pointed";
import { useDesignList, useDesignSource, useWriteDesign } from "./designData";
import { DesignPanelView, type DesignStart, type DesignWayIn } from "./DesignPanelView";
import { DesignPicture } from "./DesignPicture";
import { pointingContext, pointingKey } from "./designPointing";
import { useDesignReveal } from "./designReveal";
import { useDesignTabs } from "./useDesignTabs";
import { askForDesign, designName, newDesignFiles, newDesignPath } from "./designStart";
import { DrawnDesign } from "./DrawnDesign";

/** What the panel asks of the conversation's composer (`ChatComposerHandle`). */
interface DesignComposer {
  readonly pointDesign: (
    selection: ReturnType<typeof pointingContext> | null,
    options?: { focus?: boolean; held?: boolean },
  ) => void;
  readonly insertTextAtEnd: (
    text: string,
    options?: { ensureLeadingBoundary?: boolean },
  ) => boolean;
  readonly focusAtEnd: () => void;
}

export interface DesignPanelProps {
  readonly threadRef: NonNullable<Parameters<typeof useDesignTabs>[0]>;
  /** The design's folder; null for the way in. */
  readonly path: string | null;
  readonly mate: string | undefined;
  readonly composer: RefObject<DesignComposer | null>;
  /** The folder this conversation works in: a new design starts in its working copy. */
  readonly workingFolder: string | null;
  /** True while a design is open: the panel takes the room, the conversation stays beside it. */
  readonly onDrawingChange: (drawing: boolean) => void;
}

export function DesignPanel(props: DesignPanelProps) {
  const { threadRef, path, composer } = props;
  const environmentId = threadRef.environmentId;
  const mate = props.mate ?? "this Mate";
  const list = useDesignList(environmentId);
  const source = useDesignSource(environmentId, path);
  const write = useWriteDesign(environmentId);
  // The guide's address, as the Mate's server gives it, goes in every design chip as it is.
  const guide = list.state === "known" ? list.guide : null;
  const homeCopy = list.state === "known" ? copyOfFolder(list.copies, props.workingFolder) : null;
  const now = useNowMs(path === null);
  const [wayIn, setWayIn] = useState<DesignWayIn>("list");

  const openDesign = (to: string) => useRightPanelStore.getState().openDesign(threadRef, to);
  const showWayIn = (page: DesignWayIn) => {
    setWayIn(page);
    if (path !== null) useRightPanelStore.getState().open(threadRef, "design");
  };

  // With one design and no tab of it open yet, the way in opens it at once.
  const only = list.state === "known" && list.designs.length === 1 ? list.designs[0]!.path : null;
  const onlyTabOpen = useRightPanelStore((store) =>
    only === null
      ? false
      : Object.values(store.byThreadKey).some((panel) =>
          panel.surfaces.some((surface) => surface.id === `design:${only}`),
        ),
  );
  useEffect(() => {
    if (path === null && only !== null && !onlyTabOpen && wayIn === "list") {
      useRightPanelStore.getState().openDesign(threadRef, only);
    }
  }, [only, onlyTabOpen, path, threadRef, wayIn]);

  // Drawing, the panel takes the room; it gives it back when the design closes.
  const drawing = useEffectEvent((value: boolean) => props.onDrawingChange(value));
  useEffect(() => {
    if (path === null) return;
    drawing(true);
    return () => drawing(false);
  }, [path]);

  // What the canvas points at goes to the composer as one chip, only when it changes: a chip taken
  // off stays off until the person points at something else.
  const pointed = useRef<PointedDesign | null>(null);
  const point = (next: PointedDesign | null, picked: boolean) => {
    if (pointingKey(next) === pointingKey(pointed.current)) return;
    pointed.current = next;
    composer.current?.pointDesign(next === null ? null : pointingContext(next, guide), {
      held: !picked,
    });
  };

  const ask = () => {
    if (path === null) return;
    const at = pointed.current ?? { design: path, at: [] };
    composer.current?.pointDesign(pointingContext(at, guide), { focus: true });
  };

  // A sent chip pressed: its place is shown, without a new chip for it.
  const asked = useDesignReveal((state) => (state.asked?.design === path ? state.asked : null));

  const start = async (begin: DesignStart): Promise<string | null> => {
    if (list.state !== "known") return "The designs are still being read.";
    const to = newDesignPath(
      begin.copy,
      begin.name,
      list.designs.map((design) => design.path),
    );
    if (begin.kind === "words") {
      composer.current?.insertTextAtEnd(askForDesign({ path: to, name: begin.name, guide }), {
        ensureLeadingBoundary: true,
      });
      composer.current?.focusAtEnd();
      return null;
    }
    const style = begin.kind === "style" ? await loadDesignStyle(begin.style) : null;
    const answer = await write(
      to,
      newDesignFiles({
        name: designName(begin.name || (style?.name ?? "")),
        theme: style?.theme ?? null,
        screen: style?.sample ?? null,
      }),
    );
    if (answer.kind === "failed") return answer.message;
    if (answer.kind === "conflict") return `${to} stands already: give it another name.`;
    setWayIn("list");
    openDesign(to);
    return null;
  };

  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (path === null || event.key.toLowerCase() !== "k") return;
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    ask();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDownCapture={onKeyDownCapture}>
      <DesignPanelView
        canvas={
          source === null ? null : (
            <DrawnDesign
              asked={asked}
              askLabel={`Ask ${mate}`}
              key={source.path}
              onAsk={ask}
              onBack={() => showWayIn("list")}
              onPoint={point}
              onShown={() => {
                if (asked !== null) useDesignReveal.getState().settle(asked.at);
              }}
              source={source}
            />
          )
        }
        list={list}
        mate={mate}
        now={now}
        homeCopy={homeCopy}
        onOpen={openDesign}
        onStart={start}
        onWayIn={showWayIn}
        open={source}
        picture={(at) => <LiveDesignPicture environmentId={environmentId} path={at} />}
        wayIn={wayIn}
      />
    </div>
  );
}

/** A design's card picture, read while its card is shown. */
function LiveDesignPicture(props: {
  readonly environmentId: DesignPanelProps["threadRef"]["environmentId"];
  readonly path: string;
}) {
  const source = useDesignSource(props.environmentId, props.path);
  if (source === null || source.files.size === 0) return null;
  return <DesignPicture assets={source.assets} files={source.files} />;
}

/** The working copy a folder stands in (`/var/www/app/src` is in `app`); null when none. */
function copyOfFolder(copies: ReadonlyArray<string>, folder: string | null): string | null {
  if (folder === null) return null;
  const segments = folder.split("/");
  return copies.find((copy) => copy !== "" && segments.includes(copy)) ?? null;
}
