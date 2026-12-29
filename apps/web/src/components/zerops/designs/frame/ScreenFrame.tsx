/**
 * One screen on the canvas: a sandboxed frame loaded once from its composed page, then changed in
 * place by the runtime for every later text. It registers its port with the session, measures its
 * own height and sleeps while far out of view.
 */
import { createContext, memo, use, useEffect, useLayoutEffect, useRef, useState } from "react";

import { LOOSE_ATTRIBUTE, type ComposedScreen } from "@t3tools/shared/design/compose";
import type { Box, DesignText, NodeId, Point, ScreenTree } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import {
  SCREENS_GLIDE_MS,
  useDesignSessionStore,
  type DesignSession,
  type FramePort,
  type FrameStill,
} from "../designSession";
import type { Piece } from "../stage/closePiece";
import { followAcross } from "../ownSteps";
import { PageStillsContext } from "../stage/stillsContext";
import { htmlDataOf } from "./composeFrame";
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

/** How long a look waits for the frame to take today's text before it asks on the one it has. */
const ANSWER_WAIT_MS = 800;

/** How long a page may take to draw its picture: its fonts and easing are waited for first. */
const STILL_WAIT_MS = 6000;

/** A change's hand as its morph says it: none for nobody's. */
const handOf = (hand: string | null) => (hand === null ? {} : { hand });

export interface ScreenFrameProps {
  readonly screen: string;
  /** The screen's text `composed` was made from: the frame's element names are this text's. */
  readonly text: string;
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
  // A page that comes live draws there unseen until it is whole (`whole`: its fonts in, every
  // picture it draws come or failed), WHOLE_WAIT_MS at most, under its picture or, with none yet,
  // its ground; then it shows in one frame, and what lies on it (its grid, its guides) with it.
  // Under a picture its heights wait too, so what a fallback face makes of it meanwhile moves
  // nothing; with no picture they come at once, so the page stands as tall as it will.
  const stills = use(PageStillsContext);
  const [pictured] = useState(() => stills?.now(screen) !== undefined);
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
  const [first] = useState(() => text);
  const versions = useRef(new Map<number, string>([[0, first]]));
  const posted = useRef(0);
  // What names elements of a text the frame has not been sent yet waits for the morph that sends
  // it: a question about a text just inserted would otherwise find nothing, and never ask again.
  const asked = useRef<FrameQuestions | null>(null);
  // The last watch, sent again after each morph with its elements followed into the new text: the
  // frame names elements anew with each page, so a watch left in the old names would measure others.
  const rewatch = useRef<() => void>(() => undefined);
  // The element written in here, followed by its id into a text the frame is sent: its name there,
  // null where it is gone, undefined where nothing is written in.
  const fieldIn = useRef<(text: string) => NodeId | null | undefined>(() => undefined);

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
    const trees = new Map<string, ScreenTree>();
    const treeOfText = (of: string): ScreenTree => {
      const known = trees.get(of);
      if (known) return known;
      const tree = readScreen(of);
      if (trees.size > 8) trees.delete(trees.keys().next().value!);
      trees.set(of, tree);
      return tree;
    };
    /** Each text of this page the canvas held, with the ids it named its elements by. */
    const idsOfText = new Map<string, ReadonlyArray<string> | undefined>();
    const heard = (file: Pick<DesignText, "text" | "ids"> | undefined) => {
      if (file === undefined) return;
      idsOfText.delete(file.text);
      idsOfText.set(file.text, file.ids);
      if (idsOfText.size > 16) idsOfText.delete(idsOfText.keys().next().value!);
    };
    heard(store.getState().files.get(screen));
    const hearTexts = store.subscribe((state) => heard(state.files.get(screen)));
    /** Element names of one text, named in another, by ids (`followAcross`); a gone one has none. */
    const rename = (
      from: string | undefined,
      to: string | undefined,
      nodes: ReadonlyArray<NodeId>,
    ) => {
      if (from === undefined || to === undefined || from === to) {
        return new Map(nodes.map((node) => [node, node]));
      }
      // An element inside an instance (`n3/n2`) follows its instance; its node in the component
      // stays as it is.
      const followed = followAcross(
        { tree: treeOfText(from), ids: idsOfText.get(from) },
        { tree: treeOfText(to), ids: idsOfText.get(to) },
        nodes.map((node) => node.split("/")[0]!),
      );
      return new Map(
        nodes.flatMap((node) => {
          const [instance, inner] = node.split("/");
          const now = followed.get(instance!);
          return now === undefined ? [] : [[node, inner === undefined ? now : `${now}/${inner}`]];
        }),
      );
    };
    const nowText = () => store.getState().files.get(screen)?.text;
    /**
     * Runs at once when the frame has today's text, else after its morph: a look at most an
     * answer's wait later; what a hand asks (`clock` false) only once the frame has it.
     */
    const whenCurrent = (run: () => void, clock = true) => {
      if (questions.ended() || nowText() === versions.current.get(posted.current)) {
        run();
        return;
      }
      let done = false;
      const once = () => {
        if (done) return;
        done = true;
        run();
      };
      questions.waits(once);
      if (clock) setTimeout(once, ANSWER_WAIT_MS);
    };
    /** Names the canvas uses today, as the frame's last page names them. */
    /** Nodes named in `from` (the canvas's text now, by default), named in the page the frame shows. */
    const toFrame = (nodes: ReadonlyArray<NodeId>, from: string | undefined = nowText()) => {
      const map = rename(from, versions.current.get(posted.current), nodes);
      return nodes.flatMap((node) => map.get(node) ?? []);
    };
    /** Names in the page of `version`, as the canvas names them today. */
    const toNow = (version: number, nodes: ReadonlyArray<NodeId>) =>
      rename(versions.current.get(version), nowText(), nodes);
    /**
     * A message named in the canvas's text `from`, as the page the frame shows names it: one that
     * waited for the frame (`whenCurrent`) is named in the text it was said in, never in the one
     * standing when it goes (an answer in between moves what it names).
     */
    const translated = (message: ToFrame, from: string | undefined = nowText()): ToFrame => {
      switch (message.kind) {
        case "watch":
        case "places":
          return { ...message, nodes: toFrame(message.nodes, from) };
        case "preview":
          return { ...message, nodes: toFrame(message.nodes, from) };
        case "pressed": {
          const nodes = Object.keys(message.looks);
          const named = toFrame(nodes, from);
          return {
            ...message,
            looks: Object.fromEntries(
              nodes.flatMap((node, at) =>
                named[at] === undefined ? [] : [[named[at], message.looks[node]!] as const],
              ),
            ),
          };
        }
        case "heard":
          // Words heard on an element the frame's page does not hold are laid nowhere, never on
          // the element that stands at its old place.
          return message.node === null
            ? message
            : { ...message, node: toFrame([message.node], from)[0] ?? null };
        case "arrange":
        case "carried": {
          const keys = Object.keys(message.moves);
          const map = rename(from, versions.current.get(posted.current), keys);
          const moves: Record<NodeId, readonly [number, number]> = {};
          for (const key of keys) {
            const named = map.get(key);
            if (named) moves[named] = message.moves[key]!;
          }
          return { ...message, moves };
        }
        case "text-edit":
          return message.node === null
            ? message
            : {
                ...message,
                node: toFrame([message.node], from)[0] ?? message.node,
                ...(message.twins === undefined ? {} : { twins: toFrame(message.twins, from) }),
              };
        default:
          return message;
      }
    };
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
        if (versions.current.get(answer.version) === nowText()) return answer.chain;
      }
    };
    const looks = async (nodes: ReadonlyArray<NodeId>, options?: { readonly laid?: boolean }) => {
      await new Promise<void>((resolve) => whenCurrent(resolve));
      const answer = await ask<{ looks: ReadonlyArray<NodeLook>; version: number }>(
        (id) => ({
          kind: "styles",
          id,
          nodes: toFrame(nodes),
          ...(options?.laid === true ? { laid: true as const } : {}),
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
      readonly text: string | undefined;
    } | null = null;
    /**
     * Words heard in each line as last sent, with the text they were named in: a new page
     * renames its elements, so the line is sent again after each one, on the same element by its
     * id, or taken away where it is gone; never left under a name another element now has. When
     * nothing heard stands any more is the canvas's to say (`lineNow`), never the frame's.
     */
    const lastHeard = new Map<
      string,
      { readonly message: Extract<ToFrame, { kind: "heard" }>; readonly text: string | undefined }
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
      (message: Extract<FromFrame, { readonly kind: "typed" | "key" }>) => void
    >();
    let lastField: { readonly node: NodeId; readonly text: string | undefined } | null = null;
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
        if (message.kind === "morph" || message.kind === "sleep") post(message);
        // A press's look goes at once, by the names of the page the frame shows: it is shown
        // before the page that holds it, never after it.
        else if (message.kind === "pressed") post(translated(message));
        else {
          const from = nowText();
          whenCurrent(() => post(translated(message, from)));
        }
      },
      hit,
      looks,
      page,
      focus: () => frame.focus({ preventScroll: true }),
      typing: (listener) => {
        typingListeners.add(listener);
        return () => typingListeners.delete(listener);
      },
      drawn: (version, node) => {
        const text = versions.current.get(version);
        const named = rename(nowText(), text, [node]).get(node);
        return text === undefined || named === undefined ? null : { text, node: named };
      },
      still,
    };
    const session = store.getState();
    session.registerFrame(screen, port);
    // Boxes are named in the text they were measured in: a new text renames them, so a name never
    // points at another element's box, and a gone element's box goes with it.
    const stopFollowing = store.subscribe((state, previous) => {
      const was = previous.files.get(screen)?.text;
      const now = state.files.get(screen)?.text;
      const boxes = state.boxes.get(screen);
      if (was === now || !boxes) return;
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
            versions.current.set(posted.current, "");
            questions.waits(() => questions.again());
            setAnew((count) => count + 1);
          }
          ready.current = true;
          // Up, it has drawn the page it loaded: the first text, unknown once its version went.
          store.getState().drew(screen, versions.current.get(0));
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
          store.getState().drew(screen, versions.current.get(message.version));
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
      hearTexts();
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
      versions.current.set(posted.current, text);
    } else {
      sentBody.current = key;
      const version = posted.current + 1;
      posted.current = version;
      versions.current.set(version, text);
      // A frame answers at most a few changes behind.
      versions.current.delete(version - 12);
      // The element written in here, as this text names it: the frame draws on it with that one
      // element only, and keeps it, gone, until it is left.
      const editing = fieldIn.current(text);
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
  }, [composed, animate, marked, screen, store, text, anew]);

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
