/**
 * One screen on the canvas: a sandboxed frame loaded once from its composed page, then changed in
 * place by the runtime for every later text. It registers its port with the session, measures its
 * own height and sleeps while far out of view.
 */
import { memo, useEffect, useRef, useState } from "react";

import type { ComposedScreen } from "@t3tools/shared/design/compose";
import type { Box, NodeId, Point } from "@t3tools/shared/design/model";

import { useDesignSessionStore, type FramePort } from "../designSession";
import {
  frameEnvelope,
  readFrameMessage,
  type HitNode,
  type NodeLook,
  type ToFrame,
} from "./protocol";

/** How long a question may wait on a frame before it counts as unanswered. */
const ANSWER_WAIT_MS = 800;

export interface ScreenFrameProps {
  readonly screen: string;
  readonly title: string;
  readonly composed: ComposedScreen;
  readonly theme: string | null;
  /** The person's own edit lands at once; somebody else's draws in. */
  readonly animate: boolean;
  readonly place: Box;
  readonly height: number;
}

export const ScreenFrame = memo(function ScreenFrame({
  screen,
  title,
  composed,
  theme,
  animate,
  place,
  height,
}: ScreenFrameProps) {
  const store = useDesignSessionStore();
  const frameRef = useRef<HTMLIFrameElement>(null);
  // The page is loaded once; every later text goes to the runtime.
  const [document] = useState(() => composed.document);
  const ready = useRef(false);
  const sentBody = useRef<string | null>(null);
  const queued = useRef<ToFrame[]>([]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let nextId = 0;
    const waiting = new Map<number, (value: unknown) => void>();
    const failedUrls = new Set<string>();
    const post = (message: ToFrame) => {
      if (!ready.current) {
        // Only the newest of each kind matters before the runtime is up.
        queued.current = [...queued.current.filter((m) => m.kind !== message.kind), message];
        return;
      }
      frame.contentWindow?.postMessage(frameEnvelope(message), "*");
    };
    const ask = <T,>(make: (id: number) => ToFrame, fallback: T): Promise<T> =>
      new Promise((resolve) => {
        const id = ++nextId;
        const timer = setTimeout(() => {
          waiting.delete(id);
          resolve(fallback);
        }, ANSWER_WAIT_MS);
        waiting.set(id, (value) => {
          clearTimeout(timer);
          resolve(value as T);
        });
        post(make(id));
      });
    const port: FramePort = {
      post,
      hit: (point: Point) =>
        ask<ReadonlyArray<HitNode>>((id) => ({ kind: "hit", id, x: point.x, y: point.y }), []),
      looks: (nodes: ReadonlyArray<NodeId>) =>
        ask<ReadonlyArray<NodeLook>>((id) => ({ kind: "styles", id, nodes }), []),
    };
    const session = store.getState();
    session.registerFrame(screen, port);
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      const message = readFrameMessage(event.data);
      if (!message) return;
      switch (message.kind) {
        case "ready": {
          ready.current = true;
          const backlog = queued.current;
          queued.current = [];
          for (const item of backlog) post(item);
          break;
        }
        case "height":
          store.getState().setHeight(screen, Math.max(1, message.height));
          break;
        case "boxes":
          store.getState().setBoxes(screen, message.boxes);
          break;
        case "hit":
          waiting.get(message.id)?.(message.chain);
          waiting.delete(message.id);
          break;
        case "styles":
          waiting.get(message.id)?.(message.looks);
          waiting.delete(message.id);
          break;
        case "asset-error":
          if (!failedUrls.has(message.url)) {
            failedUrls.add(message.url);
            const name = decodeURIComponent(message.url.split("?")[0]!.split("/").at(-1) ?? "");
            const named = store.getState().tree(screen)?.head.title ?? screen;
            store.getState().say(`${name || "A picture"} did not load in ${named}.`);
          }
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      store.getState().registerFrame(screen, null);
      for (const resolve of waiting.values()) resolve([]);
    };
  }, [screen, store]);

  // Every later text goes to the runtime in place.
  useEffect(() => {
    const port = store.getState().frame(screen);
    if (!port) return;
    const key = `${theme ?? ""}\u0000${composed.live.imports}\u0000${composed.live.styles}\u0000${JSON.stringify(composed.live.bodyAttributes)}\u0000${composed.live.body}`;
    if (sentBody.current === null) {
      sentBody.current = key;
      // The first page is the one the frame loaded; only a theme differs from it.
      if (theme === null) return;
    }
    if (sentBody.current === key) return;
    sentBody.current = key;
    port.post({ kind: "morph", ...composed.live, theme, animate });
  }, [composed, theme, animate, screen, store]);

  return (
    <iframe
      ref={frameRef}
      className="pointer-events-none absolute top-0 left-0 block border-0 shadow-xs"
      data-screen={screen}
      sandbox="allow-scripts"
      srcDoc={document}
      style={{
        width: place.width,
        height,
        transform: `translate(${place.x}px, ${place.y}px)`,
      }}
      tabIndex={-1}
      title={title}
    />
  );
});
