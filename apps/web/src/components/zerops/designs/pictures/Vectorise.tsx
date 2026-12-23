/**
 * Turn into shapes: a picture of the design traced on the Mate (its server's tracer, nothing sent
 * anywhere) into a drawing that stays sharp at any size, for logos, icons and flat drawings. The
 * dialog shows the picture beside its tracing, in flat colours or black and white, and only
 * "Put it in" changes the screen: the drawing takes the picture element's place, keeping its
 * classes, name and words, as one undo step. The picture's file stays in the design.
 */
import type { NodeId } from "@t3tools/shared/design/model";
import { nodeSource } from "@t3tools/shared/design/tree";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords } from "@t3tools/shared/listWords";
import { useEffect, useState, useSyncExternalStore } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";

import type { DesignSessionStore } from "../designSession";
import { useDesignSessionStore } from "../designSession";
import { inlineDrawing, type PictureMarks, shapeCount } from "./vectorise.logic";

type Look = "flat" | "bw";
const LOOK_WORDS: Readonly<Record<Look, string>> = {
  flat: "Flat colours",
  bw: "Black and white",
};

interface Opened {
  readonly store: DesignSessionStore;
  readonly screen: string;
  readonly node: NodeId;
  /** The picture's file in the design, and its address as the page loads it. */
  readonly file: string;
  readonly address: string;
  /** The element as it stood when the dialog opened: it is put back only over the same one. */
  readonly source: string;
  readonly marks: PictureMarks;
}

let opened: Opened | null = null;
const listeners = new Set<() => void>();
const watch = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const setOpened = (next: Opened | null) => {
  opened = next;
  for (const listener of listeners) listener();
};

/** Opens the dialog over the picture element `node`, or says why this one cannot be traced. */
export function openVectorise(store: DesignSessionStore, screen: string, node: NodeId) {
  const session = store.getState();
  const tree = session.tree(screen);
  const text = session.files.get(screen)?.text;
  const element = tree?.nodes.get(node);
  if (!tree || text === undefined || !element || element.tag !== "img") {
    session.say("Select one picture.");
    return;
  }
  const file = (element.attributes.get("src")?.trim() ?? "").replace(/^\.\//u, "");
  const address = file === "" ? null : session.assetUrl(file);
  if (address === null) {
    session.say("Only a picture saved in this design can be turned into shapes.");
    return;
  }
  setOpened({
    store,
    screen,
    node,
    file,
    address,
    source: nodeSource(text, tree, node),
    marks: {
      className: element.attributes.get("class") ?? "",
      label: element.attributes.get("alt") ?? "",
      name: element.attributes.get("data-name") ?? null,
      size: sizeOf(element.attributes.get("width"), element.attributes.get("height")),
    },
  });
}

/** A picture's own width and height attributes, in pixels; null without both. */
function sizeOf(width: string | undefined, height: string | undefined) {
  const w = Number(width);
  const h = Number(height);
  return w > 0 && h > 0 ? { width: w, height: h } : null;
}

/** Puts `html` in the picture element's place, unless the element changed since the dialog opened. */
function putIn(picture: Opened, html: string): string | null {
  const now = picture.store.getState();
  const tree = now.tree(picture.screen);
  const text = now.files.get(picture.screen)?.text;
  const element = tree?.nodes.get(picture.node);
  const parent =
    element?.parent === null || element?.parent === undefined
      ? undefined
      : tree?.nodes.get(element.parent);
  if (
    !tree ||
    text === undefined ||
    !parent ||
    nodeSource(text, tree, picture.node) !== picture.source
  ) {
    return "The picture changed meanwhile; open it again.";
  }
  now.edit(picture.screen, [
    { kind: "remove", nodes: [picture.node] },
    { kind: "insert", parent: parent.id, index: parent.children.indexOf(picture.node), html },
  ]);
  return null;
}

export function Vectorise() {
  const store = useDesignSessionStore();
  const state = useSyncExternalStore(watch, () => opened);
  if (state === null || state.store !== store) return null;
  return <VectoriseDialog key={`${state.screen}:${state.node}`} picture={state} />;
}

type Traced = { readonly svg: string } | { readonly failed: string };

function VectoriseDialog({ picture }: { readonly picture: Opened }) {
  const [look, setLook] = useState<Look>("flat");
  const [traced, setTraced] = useState<Partial<Record<Look, Traced>>>({});
  const [refusal, setRefusal] = useState<string | null>(null);
  // The picture's own size, read as the preview loads it, where its element names none.
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const marks = { ...picture.marks, size: picture.marks.size ?? natural };
  const shown = traced[look];

  useEffect(() => {
    if (traced[look] !== undefined) return;
    let current = true;
    picture.store
      .getState()
      .vectorise(picture.file, look)
      .then(
        (svg): Traced => ({ svg }),
        (error: unknown): Traced => ({
          failed: failureWords(error, "This picture could not be traced."),
        }),
      )
      .then((answer) => {
        if (current) setTraced((before) => ({ ...before, [look]: answer }));
      });
    return () => {
      current = false;
    };
  }, [look, picture, traced]);

  const drawing = shown !== undefined && "svg" in shown ? inlineDrawing(shown.svg, marks) : null;
  const close = () => setOpened(null);
  const put = () => {
    if (drawing === null) return;
    const failed = putIn(picture, drawing);
    if (failed !== null) {
      setRefusal(failed);
      return;
    }
    close();
  };

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) close();
      }}
      open
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Turn into shapes</DialogTitle>
          <DialogDescription>
            The Mate traces the picture into shapes that stay sharp at any size. Best for logos,
            icons and flat drawings; a photo comes out as a poster.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            <ToggleGroup
              aria-label="How it is traced"
              onValueChange={([value]) => {
                if (value === "flat" || value === "bw") setLook(value);
              }}
              value={[look]}
            >
              {(Object.keys(LOOK_WORDS) as Look[]).map((each) => (
                <Toggle key={each} value={each}>
                  {LOOK_WORDS[each]}
                </Toggle>
              ))}
            </ToggleGroup>
            <div className="grid grid-cols-2 gap-3">
              <figure className="flex min-w-0 flex-col gap-1.5">
                <PictureFrame className="h-48 w-full" size="control">
                  <img
                    alt=""
                    className="size-full object-contain"
                    onLoad={(event) =>
                      setNatural({
                        width: event.currentTarget.naturalWidth,
                        height: event.currentTarget.naturalHeight,
                      })
                    }
                    src={picture.address}
                  />
                </PictureFrame>
                <Text render={<figcaption />} variant="meta">
                  Picture
                </Text>
              </figure>
              <figure className="flex min-w-0 flex-col gap-1.5">
                <PictureFrame className="h-48 w-full" size="control" waiting={shown === undefined}>
                  {shown !== undefined && "svg" in shown ? (
                    <img
                      alt=""
                      className="size-full object-contain"
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(shown.svg)}`}
                    />
                  ) : null}
                </PictureFrame>
                <Text render={<figcaption />} variant="meta">
                  {shown === undefined
                    ? "Tracing…"
                    : "svg" in shown
                      ? `${countWords(shapeCount(shown.svg), "shape")}, ${Math.max(1, Math.round(shown.svg.length / 1024))} KB`
                      : "Shapes"}
                </Text>
              </figure>
            </div>
            {shown !== undefined && "failed" in shown ? (
              <Text render={<p />} role="alert" variant="error">
                {shown.failed}
              </Text>
            ) : refusal !== null ? (
              <Text render={<p />} role="alert" variant="error">
                {refusal}
              </Text>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button onClick={close} type="button" variant="secondary">
            Cancel
          </Button>
          <Button
            aria-busy={shown === undefined || undefined}
            disabled={drawing === null}
            onClick={put}
            type="button"
          >
            {shown === undefined ? <Spinner /> : null}
            Put it in
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
