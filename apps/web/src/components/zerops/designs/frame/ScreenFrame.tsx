/**
 * One screen on the canvas: a sandboxed frame loaded once from its composed page, then changed in
 * place by the runtime for every later text. It registers its port with the session, measures its
 * own height and sleeps while far out of view.
 */
import { createContext, memo, use, useEffect, useLayoutEffect, useRef, useState } from "react";

import { LOOSE_ATTRIBUTE, type ComposedScreen } from "@t3tools/shared/design/compose";
import type { Box, NodeId, Point } from "@t3tools/shared/design/model";

import {
  SCREENS_GLIDE_MS,
  useDesignSessionStore,
  type DesignSession,
  type FramePort,
  type FrameStill,
} from "../designSession";
import type { Piece } from "../stage/closePiece";
import { PageStillsContext } from "../stage/stillsContext";
import { htmlDataOf } from "./composeFrame";
import { frameNames, sameNames, type NamedText } from "./frameNames";
import { type FrameQuestions, frameQuestions } from "./questions";
import {
  frameEnvelope,
  readFrameMessage,
  type FromFrame,
  type HandedPicture,
  type HitNode,
  type NodeLook,
  type SeenBox,
  type ToFrame,
} from "./protocol";

/** How long a page's picture stands over its coming frame at most, waiting for it to be whole. */
const WHOLE_WAIT_MS = 8000;

/** How long a page may take to draw its picture: its fonts and easing are waited for first. */
const STILL_WAIT_MS = 6000;

/** A change's hand as its morph says it: none for nobody's. */
const handOf = (hand: string | null) => (hand === null ? {} : { hand });

export interface ScreenFrameProps {
  readonly screen: string;
  /** The screen's text `composed` was made from: the frame's element names are this text's. */
  readonly text: string;
  /** Its elements' design ids, as the canvas holds them for `text`; none known: undefined. */
  readonly ids: ReadonlyArray<string> | undefined;
  readonly title: string;
  readonly composed: ComposedScreen;
  /** The person's own edit lands at once; somebody else's draws in. */
  readonly animate: boolean;
  /** Somebody else made the change: the frame walks it (`walk`), drawn in or, with less motion, still. */
  readonly marked: boolean;
  readonly place: Box;
  readonly height: number;
  /** It glides to a new place (a tidy) rather than standing there at once. */
  readonly glide: boolean;
}

/**
 * A design handed on, as its frames need to know it. Only the design viewer's entry
 * (`designViewer.tsx`) gives this a value; inside the app nothing does.
 *
 * With it a screen's frame keeps its page's origin: a design handed on is opened from disk too,
 * where a frame without an origin loads nothing of the folder, not a picture and not a font. It is
 * safe there: beside the frame stands no app and no account, only the same design's own data,
 * which the folder's pages hold as well; and at a link the service's own sandbox takes the origin
 * away again.
 *
 * `rules`: each screen's rules as Tailwind built them when the design was handed on, so its frame
 * loads and runs no Tailwind (a megabyte and a half for every frame). Its pictures are the stage's
 * stills (`stage/pictureStills.ts`).
 */
export const HandedFrames = createContext<{
  readonly rules: ReadonlyMap<string, string>;
} | null>(null);

export const ScreenFrame = memo(function ScreenFrame({
  screen,
  text,
  ids,
  title,
  composed,
  animate,
  marked,
  place,
  height,
  glide,
}: ScreenFrameProps) {
  const store = useDesignSessionStore();
  const handed = use(HandedFrames);
  const sharesOrigin = handed !== null;
  // A page that comes live under a picture of it as it is now draws there unseen until it is
  // whole (`whole`: its fonts in, every picture it draws come or failed), WHOLE_WAIT_MS at most;
  // then it shows in one frame, and what lies on it (its grid, its guides) with it. Its heights
  // wait too, so what a fallback face makes of it meanwhile moves nothing. Under an old picture,
  // or none, it shows as soon as it is up (`frameShows`), its heights at once.
  const stills = use(PageStillsContext);
  const [pictured] = useState(() => stills?.isNow(screen) === true);
  const [whole, setWhole] = useState(false);
  const wholeNow = useRef(!pictured);
  const heightWaiting = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!whole) return;
    wholeNow.current = true;
    if (heightWaiting.current !== null) store.getState().setHeight(screen, heightWaiting.current);
    heightWaiting.current = null;
    store.getState().setStanding(screen, true);
  }, [screen, store, whole]);
  useEffect(() => {
    if (whole) return;
    const timer = setTimeout(() => setWhole(true), WHOLE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [whole]);
  const frameRef = useRef<HTMLIFrameElement>(null);
  // The page is loaded once; every later text goes to the runtime.
  const [document] = useState(() => composed.document);
  const ready = useRef(false);
  const sentBody = useRef<string | null>(null);
  // Counts the times the frame's page began anew: today's text is sent to it again.
  const [anew, setAnew] = useState(0);
  const queued = useRef<ToFrame[]>([]);
  // Which text the frame's page stands for: each change goes with a version, and the frame says
  // the version it had when it answers. An agent's write between a question and its answer would
  // otherwise name other elements by the same ids.
  const [first] = useState<NamedText>(() => ({ text, ids }));
  const versions = useRef(new Map<number, NamedText>([[0, first]]));
  const posted = useRef(0);
  // What names elements of a text the frame has not been sent yet waits for the morph that sends
  // it: a question about a text just inserted would otherwise find nothing, and never ask again.
  const asked = useRef<FrameQuestions | null>(null);
  // The last watch, sent again after each morph with its elements followed into the new text: the
  // frame names elements anew with each page, so a watch left in the old names would measure others.
  const rewatch = useRef<() => void>(() => undefined);
  // The element written in here, followed by its id into a text the frame is sent: its name there,
  // null where it is gone, undefined where nothing is written in.
  const fieldIn = useRef<(text: NamedText) => NodeId | null | undefined>(() => undefined);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const questions = frameQuestions();
    asked.current = questions;
    const failedUrls = new Set<string>();
    const post = (message: ToFrame) => {
      if (!ready.current) {
        // Only the newest of each kind matters before the runtime is up; a question is each its own.
        queued.current = [
          ...queued.current.filter((m) => m.kind !== message.kind || "id" in m),
          message,
        ];
        return;
      }
      frame.contentWindow?.postMessage(frameEnvelope(message), "*");
    };
    /**
     * What a hand asks the page (what lies under a point, how things look) is waited for until the
     * page answers, however busy it is drawing a text that came in: a press, a pull's start or a
     * handle is answered by what she pressed on, never dropped to nothing by a clock. The page
     * begun anew is asked again (`again`); only a frame that goes answers the fallback.
     */
    const ask = <T,>(make: (id: number) => ToFrame, fallback: T): Promise<T> =>
      questions.ask((id) => post(make(id)), fallback);
    /** The page the canvas shows now, with its ids: what names its elements. */
    const nowText = (): NamedText | undefined => {
      const file = store.getState().files.get(screen);
      return file === undefined ? undefined : { text: file.text, ids: file.ids };
    };
    const { rename, whenCurrent, toFrame, toNow, translated, send } = frameNames({
      now: nowText,
      sent: (version = posted.current) => versions.current.get(version),
      ended: () => questions.ended(),
      waits: (run) => questions.waits(run),
      later: (run, ms) => void setTimeout(run, ms),
    });
    // Asked of the page that has laid the text the canvas shows, and answered by it: a press right
    // after an undo never finds what the undo brought back missing, nor loses its answer to names of
    // a text the canvas left meanwhile (it is asked again of the page that came). Null where the
    // frame went before it answered.
    const hit = async (point: Point): Promise<ReadonlyArray<HitNode> | null> => {
      for (;;) {
        await new Promise<void>((resolve) => whenCurrent(resolve, false));
        const answer = await ask<{ chain: ReadonlyArray<HitNode>; version: number } | null>(
          (id) => ({ kind: "hit", id, x: point.x, y: point.y }),
          null,
        );
        if (answer === null) return null;
        if (sameNames(versions.current.get(answer.version), nowText())) return answer.chain;
      }
    };
    const looks = async (
      nodes: ReadonlyArray<NodeId>,
      options?: { readonly laid?: boolean; readonly brief?: boolean },
    ) => {
      await new Promise<void>((resolve) => whenCurrent(resolve));
      const answer = await ask<{ looks: ReadonlyArray<NodeLook>; version: number }>(
        (id) => ({
          kind: "styles",
          id,
          nodes: toFrame(nodes),
          ...(options?.laid === true ? { laid: true as const } : {}),
          ...(options?.brief === true ? { brief: true as const } : {}),
        }),
        { looks: [], version: posted.current },
      );
      const map = toNow(
        answer.version,
        answer.looks.map((look) => look.node),
      );
      return answer.looks.flatMap((look) => {
        const node = map.get(look.node);
        return node ? [{ ...look, node }] : [];
      });
    };
    // No wait of its own: a page still loading answers once its rules are built, and a frame that
    // goes answers every question left, and any asked after (`frameQuestions`).
    const page = () =>
      questions.ask((id) => post({ kind: "page", id }), null as string | null, {
        read: (value) => (value as { page?: string }).page ?? null,
      });
    // A still of an older text than the one sent last is no picture of the page: let go of.
    const still = (width: number, pictures?: ReadonlyArray<HandedPicture>, piece?: Piece) => {
      const asked = posted.current;
      return questions.ask(
        (id) =>
          post({
            kind: "still",
            id,
            width,
            ...(pictures ? { pictures } : {}),
            ...(piece ? { piece } : {}),
          }),
        null as FrameStill | null,
        {
          waitMs: STILL_WAIT_MS,
          read: (value) => {
            const answer = value as Partial<Extract<FromFrame, { readonly kind: "still" }>>;
            const { bitmap, page, whole, settled, holds } = answer;
            if (!bitmap || !page) return null;
            if (answer.version !== posted.current || asked !== posted.current) {
              bitmap.close();
              return null;
            }
            return {
              bitmap,
              page,
              whole: whole !== false,
              ...(settled === true ? { settled: true as const } : {}),
              ...(typeof holds === "number" ? { holds } : {}),
            };
          },
        },
      );
    };
    let lastWatch: {
      readonly nodes: ReadonlyArray<NodeId>;
      readonly text: NamedText | undefined;
    } | null = null;
    /**
     * Words heard in each line as last sent, with the text they were named in: a new page
     * renames its elements, so the line is sent again after each one, on the same element by its
     * id, or taken away where it is gone; never left under a name another element now has. When
     * nothing heard stands any more is the canvas's to say (`lineNow`), never the frame's.
     */
    const lastHeard = new Map<
      string,
      {
        readonly message: Extract<ToFrame, { kind: "heard" }>;
        readonly text: NamedText | undefined;
      }
    >();
    rewatch.current = () => {
      const now = nowText();
      for (const [line, { message, text }] of lastHeard) {
        if (message.node === null) continue;
        const node = rename(text, now, [message.node]).get(message.node) ?? null;
        const again = { ...message, node };
        if (node === null) lastHeard.delete(line);
        else lastHeard.set(line, { message: again, text: now });
        post(translated(again));
      }
      if (!lastWatch) return;
      const map = rename(lastWatch.text, now, lastWatch.nodes);
      lastWatch = { nodes: lastWatch.nodes.flatMap((node) => map.get(node) ?? []), text: now };
      post(translated({ kind: "watch", nodes: lastWatch.nodes }));
    };
    const typingListeners = new Set<
      (message: Extract<FromFrame, { readonly kind: "typed" | "key" | "mark" | "link" }>) => void
    >();
    let lastField: { readonly node: NodeId; readonly text: NamedText | undefined } | null = null;
    fieldIn.current = (text) => {
      if (lastField === null) return undefined;
      const node = rename(lastField.text, text, [lastField.node]).get(lastField.node) ?? null;
      if (node !== null) lastField = { node, text };
      return node;
    };
    const port: FramePort = {
      post: (message) => {
        if (message.kind === "text-edit")
          lastField =
            message.node === null || message.node.includes("/")
              ? null
              : { node: message.node, text: nowText() };
        if (message.kind === "watch") lastWatch = { nodes: message.nodes, text: nowText() };
        if (message.kind === "heard") {
          if (message.node === null) lastHeard.delete(message.line);
          else lastHeard.set(message.line, { message, text: nowText() });
        }
        send(message, post);
      },
      hit,
      looks,
      page,
      focus: () => frame.focus({ preventScroll: true }),
      passPresses: (on) => {
        frame.style.pointerEvents = on ? "auto" : "";
      },
      typing: (listener) => {
        typingListeners.add(listener);
        return () => typingListeners.delete(listener);
      },
      drawn: (version, node) => {
        const text = versions.current.get(version);
        const named = rename(nowText(), text, [node]).get(node);
        return text === undefined || named === undefined ? null : { text: text.text, node: named };
      },
      still,
    };
    const session = store.getState();
    session.registerFrame(screen, port);
    // Boxes are named in the text they were measured in: a new text renames them, so a name never
    // points at another element's box, and a gone element's box goes with it.
    const stopFollowing = store.subscribe((state, previous) => {
      const [wasFile, nowFile] = [previous.files.get(screen), state.files.get(screen)];
      const was = wasFile === undefined ? undefined : { text: wasFile.text, ids: wasFile.ids };
      const now = nowFile === undefined ? undefined : { text: nowFile.text, ids: nowFile.ids };
      const boxes = state.boxes.get(screen);
      if (sameNames(was, now) || !boxes) return;
      const keys = Object.keys(boxes);
      const map = rename(was, now, keys);
      const followed: Record<NodeId, Box> = {};
      for (const key of keys) {
        const named = map.get(key);
        if (named) followed[named] = boxes[key]!;
      }
      state.setBoxes(screen, followed);
    });
    // A picture a Mate is still making is no failure: while anybody draws, its missing file
    // waits, and is said only if their turn ends without it.
    const drawing = (state: DesignSession) => state.working;
    const named = (files: Iterable<string>, name: string) =>
      name !== "" && [...files].some((file) => file === name || file.endsWith(`/${name}`));
    // One put into the design a moment ago waits for the design's list to hold it: a page drawn
    // before the list said so named a file it could not load yet.
    const waits = (state: DesignSession, name: string) =>
      drawing(state) || named(state.assetsComing, name);
    const sayMissing = (name: string) => {
      const say = () => {
        const state = store.getState();
        if (!named(state.assets.keys(), name))
          state.say(`${name || "A picture"} did not load in ${state.screenName(screen)}.`);
      };
      if (!waits(store.getState(), name)) return say();
      const stop = store.subscribe((state) => {
        if (waits(state, name)) return;
        stop();
        say();
      });
      waitingMissing.push(stop);
    };
    const waitingMissing: Array<() => void> = [];
    // A component used before it is drawn is no fault while anybody draws: its page holds a calm
    // place for it (`drawing`), and says it is missing only once nobody does.
    let drew = drawing(store.getState());
    const sayDrawing = () => post({ kind: "drawing", on: drew });
    const stopDrawing = store.subscribe((state) => {
      if (drawing(state) === drew) return;
      drew = !drew;
      sayDrawing();
    });
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      const message = readFrameMessage(event.data);
      if (!message) return;
      switch (message.kind) {
        case "ready": {
          // Its page began anew (the frame loaded again): it holds the page it first loaded, so
          // today's text goes to it first, and what was open is asked again once it stands there.
          if (ready.current) {
            sentBody.current = "";
            versions.current.set(posted.current, { text: "", ids: undefined });
            questions.waits(() => questions.again());
            setAnew((count) => count + 1);
          }
          ready.current = true;
          // Up, it has drawn the page it loaded: the first text, unknown once its version went.
          store.getState().drew(screen, versions.current.get(0)?.text);
          const backlog = queued.current;
          queued.current = [];
          for (const item of backlog) post(item);
          sayDrawing();
          break;
        }
        case "whole":
          setWhole(true);
          break;
        case "moves":
          store.getState().setMoving(screen, message.moves);
          break;
        case "drawn":
          store.getState().setDrawn(screen);
          store.getState().drew(screen, versions.current.get(message.version)?.text);
          break;
        case "landed":
          store.getState().landed(screen);
          break;
        case "height":
          if (wholeNow.current) store.getState().setHeight(screen, Math.max(1, message.height));
          else heightWaiting.current = Math.max(1, message.height);
          break;
        case "boxes": {
          const keys = Object.keys(message.boxes);
          const map = toNow(message.version, keys);
          const boxes: Record<NodeId, SeenBox> = {};
          for (const key of keys) {
            const named = map.get(key);
            if (named) boxes[named] = message.boxes[key]!;
          }
          store.getState().setBoxes(screen, boxes);
          break;
        }
        case "hit":
          questions.answer(message.id, { chain: message.chain, version: message.version });
          break;
        case "styles":
          questions.answer(message.id, { looks: message.looks, version: message.version });
          break;
        case "page":
          questions.answer(message.id, { page: message.page });
          break;
        case "still":
          if (!questions.answer(message.id, message)) message.bitmap?.close();
          break;
        case "walk":
          store.getState().walked(screen, {
            animated: message.animated,
            steps: message.steps,
            ...(message.hand === undefined ? {} : { hand: message.hand }),
          });
          break;
        case "typed":
        case "key":
        case "mark":
        case "link":
          for (const listener of typingListeners) listener(message);
          break;
        case "asset-error":
          if (!failedUrls.has(message.url)) {
            failedUrls.add(message.url);
            const name = decodeURIComponent(message.url.split("?")[0]!.split("/").at(-1) ?? "");
            sayMissing(name);
          }
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      for (const stop of waitingMissing) stop();
      stopDrawing();
      stopFollowing();
      store.getState().registerFrame(screen, null);
      questions.end();
    };
  }, [screen, store]);

  // Every later text goes to the runtime in place.
  useEffect(() => {
    const port = store.getState().frame(screen);
    if (!port) return;
    const html = htmlDataOf(composed.document);
    const key = `${JSON.stringify(html)}\u0000${composed.live.imports}\u0000${composed.live.styles}\u0000${JSON.stringify(composed.live.bodyAttributes)}\u0000${composed.live.body}`;
    if (sentBody.current === null) {
      sentBody.current = key;
      // The first page is the one the frame loaded; only a theme or an axis shown differs.
      if (Object.keys(html).length === 0) return;
    }
    if (sentBody.current === key) {
      // The same page: the frame's names are this text's too.
      versions.current.set(posted.current, { text, ids });
    } else {
      sentBody.current = key;
      const version = posted.current + 1;
      posted.current = version;
      versions.current.set(version, { text, ids });
      // A frame answers at most a few changes behind.
      versions.current.delete(version - 12);
      // The element written in here, as this text names it: the frame draws on it with that one
      // element only, and keeps it, gone, until it is left.
      const editing = fieldIn.current({ text, ids });
      const landing = store.getState().landing(screen);
      port.post({
        kind: "morph",
        ...composed.live,
        html,
        animate,
        marked,
        ...(marked ? handOf(store.getState().writerOf(screen)) : {}),
        version,
        ...(editing === undefined ? {} : { editing }),
        ...(landing ? { landing: true as const } : {}),
      });
    }
    asked.current?.caughtUp();
    rewatch.current();
  }, [composed, animate, marked, screen, store, text, ids, anew]);

  // A loose thing's page is see-through: its frame takes the scheme its page is shown in, so the
  // browser paints no ground of its own behind a page whose scheme differs from the app's.
  const shownData = htmlDataOf(composed.document);
  const at = {
    width: place.width,
    height,
    transform: `translate(${place.x}px, ${place.y}px)`,
    transition: glide ? `transform ${String(SCREENS_GLIDE_MS)}ms ease-out` : undefined,
    ...(LOOSE_ATTRIBUTE in shownData
      ? { colorScheme: shownData["data-theme"] === "dark" ? "dark" : "light" }
      : {}),
  };
  return (
    <>
      <iframe
        ref={frameRef}
        className="pointer-events-none absolute top-0 left-0 block border-0"
        data-screen={screen}
        sandbox={sharesOrigin ? "allow-scripts allow-same-origin" : "allow-scripts"}
        srcDoc={document}
        style={at}
        tabIndex={-1}
        title={title}
      />
    </>
  );
});
