/**
 * The others on the canvas, through the design's room (`DesignRoom`): each person's pointer with
 * their name, what they selected (a thin outline in their colour), the text they type in ("Mira is
 * typing here", on the element, before anyone's words are at stake), and their own Mates' hands.
 * It says the person's own the same way: the pointer while it moves over a screen, the selection,
 * the text being typed and their Mate's hands where they rest. Never oneself; nothing is kept.
 */
import type { Box, NodeId } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";
import { clashWords, names, takenWords } from "./clashLines";
import { readMateFace } from "@t3tools/shared/mateFaces";
import {
  createContext,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PersonAvatar } from "~/components/zerops/primitives/PersonAvatar";
import { personMark } from "~/components/zerops/primitives/person.logic";

import { toWorld, worldBox, worldPoint } from "../canvas/geometry";
import {
  asideStands,
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  followedPerson,
  followPersonId,
  type DesignSessionStore,
  type PlacedHand,
} from "../designSession";
import { Pointer, type PointerMotion } from "./Pointer";
import { changedBy } from "./whoWrote";
import { wordsAfterOwn, wordsTakenLine, wordsTakenOver, type OwnWords } from "./wordsKept";
import {
  hereChanges,
  type DesignRoom,
  type RoomHand,
  type RoomHere,
  type RoomPerson,
  type RoomPoint,
  type RoomView,
} from "~/zerops/designs/designRoom";

/** The least time between two of the person's own words to the room: about 20 a second. */
const SAY_EVERY_MS = 50;
/** A person's pointer follows their moves this closely: each word eases in over this. */
const PERSON_GLIDE_MS = 110;
/** How far apart a server's clash and the files it is about may come: one line for both. */
const CLASH_WINDOW_MS = 1_500;
/** When a change's moved elements stand where they go (the frame eases them 240 ms). */
const SETTLED_MS = 320;
/** The stage's pixels a chip needs to the right of its pointer. */
const CHIP_ROOM = 180;

/** Where a writer's pointer rests, by hand, as its canvas placed it: what the room hears of it. */
export type HandRests = Map<string, RoomPoint>;

/** The people in the room, for every part of the canvas that shows them: heard once, by the canvas. */
export const RoomPeopleContext = createContext<ReadonlyArray<RoomPerson>>([]);

/** The people in the room, as it last said. */
export function useRoomPeople(room: DesignRoom | undefined): ReadonlyArray<RoomPerson> {
  const [people, setPeople] = useState<ReadonlyArray<RoomPerson>>([]);
  useEffect(() => (room ? room.hear(setPeople) : undefined), [room]);
  return room ? people : [];
}

export const personHue = (person: RoomPerson) => personMark(person).hue;

/**
 * A world point as the room says it: from the screen it is on, else the nearest one, so a pointer
 * between pages stands where it is on every canvas.
 */
function onScreen(store: DesignSessionStore, x: number, y: number): RoomPoint | null {
  const state = store.getState();
  let nearest: { s: string; box: Box; far: number } | null = null;
  for (const screen of state.screens) {
    const box = screenBox(state, screen);
    if (!box) continue;
    const far = Math.hypot(
      Math.max(box.x - x, 0, x - box.x - box.width),
      Math.max(box.y - y, 0, y - box.y - box.height),
    );
    if (nearest === null || far < nearest.far) nearest = { s: screen, box, far };
    if (far === 0) break;
  }
  return nearest === null
    ? null
    : { s: nearest.s, x: Math.round(x - nearest.box.x), y: Math.round(y - nearest.box.y) };
}

/** Where the person looks: the middle of the room the bars and cards leave, and the zoom. */
export function lookingAt(store: DesignSessionStore): RoomView | null {
  const { view, viewport, insetLeft, insetRight } = store.getState();
  const middle = toWorld(view, {
    x: (insetLeft + viewport.width - insetRight) / 2,
    y: viewport.height / 2,
  });
  const at = onScreen(store, middle.x, middle.y);
  return at === null ? null : { ...at, z: Math.round(view.zoom * 1000) / 1000 };
}

/**
 * Says the person's own here to the room: what changed only, at most every `SAY_EVERY_MS`, the
 * pointer only while it moves.
 */
export function useSayHere(
  room: DesignRoom | undefined,
  stage: HTMLElement | null,
  hands: ReadonlyArray<PlacedHand>,
  rests: HandRests,
  restsChanged: number,
) {
  const store = useDesignSessionStore();
  const tell = useMemo(() => (room === undefined ? null : tellerOf(room)), [room]);
  useEffect(() => (tell ? () => tell.stop() : undefined), [tell]);

  // The pointer, in the screen's own pixels, while it moves over one.
  useEffect(() => {
    if (!tell || !stage) return;
    const move = (event: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      const world = toWorld(store.getState().view, {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      tell.want({ p: onScreen(store, world.x, world.y) });
    };
    const leave = () => tell.want({ p: null });
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerleave", leave);
    return () => {
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerleave", leave);
    };
  }, [tell, stage, store]);

  // Where the person looks, for whoever follows them.
  useEffect(() => {
    if (!tell) return;
    const say = () => tell.want({ v: lookingAt(store) });
    say();
    let was = store.getState();
    return store.subscribe((state) => {
      if (state.view === was.view && state.places === was.places) return;
      was = state;
      say();
    });
  }, [tell, store]);

  // What is selected and what is typed in.
  useEffect(() => {
    if (!tell) return;
    const say = () => {
      const { selection, editingText } = store.getState();
      tell.want({
        sel:
          selection.kind === "nodes"
            ? { s: selection.screen, n: selection.nodes.slice(0, 24) }
            : null,
        typing:
          editingText && !editingText.gone
            ? { s: editingText.screen, n: [editingText.node] }
            : null,
      });
    };
    say();
    let was = store.getState();
    return store.subscribe((state) => {
      if (state.selection === was.selection && state.editingText === was.editingText) return;
      was = state;
      say();
    });
  }, [tell, store]);

  // The person's own Mate's hands, where they rest.
  useEffect(() => {
    if (!tell) return;
    const said: RoomHand[] = hands.slice(0, 6).flatMap((hand) => {
      const at = rests.get(hand.id);
      return at
        ? [{ id: hand.id, name: hand.name, face: hand.face, by: hand.by, of: hand.of, at }]
        : [];
    });
    tell.want({ hands: said.length === 0 ? null : said });
  }, [hands, rests, restsChanged, tell]);
}

/** What the person says to one room: only what changed since it last spoke, at most every tick. */
function tellerOf(room: DesignRoom) {
  let said: RoomHere = {};
  let wanted: RoomHere = {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = 0;
  const flush = () => {
    timer = null;
    const changes = hereChanges(said, wanted);
    if (!changes) return;
    said = wanted;
    last = performance.now();
    room.say(changes);
  };
  return {
    want: (here: RoomHere) => {
      wanted = { ...wanted, ...here };
      if (timer !== null) return;
      timer = setTimeout(flush, Math.max(0, SAY_EVERY_MS - (performance.now() - last)));
    },
    stop: () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}

const roomRightOf = (store: DesignSessionStore) => (x: number) => {
  const { view, viewport, insetRight } = store.getState();
  return view.x + x * view.zoom < viewport.width - insetRight - CHIP_ROOM;
};

/** The world point of a point on a screen, or null while that screen is not on the canvas. */
const worldOf = (store: DesignSessionStore, point: RoomPoint) => {
  const place = store.getState().places.get(point.s);
  return place ? { x: place.x + point.x, y: place.y + point.y } : null;
};

/** A person's pointer: it eases to each place they say, and leaves when they leave the screens. */
const PersonPointer = memo(function PersonPointer({ person }: { readonly person: RoomPerson }) {
  const store = useDesignSessionStore();
  const pointer = useRef<PointerMotion>(null);
  const at = person.here.p ?? null;
  const shown = at !== null && store.getState().places.has(at.s);
  useEffect(() => {
    const motion = pointer.current;
    if (!motion || !at) return;
    const world = worldOf(store, at);
    if (!world) return;
    if (motion.at() === null) motion.set(world.x, world.y);
    else motion.glide(world.x, world.y);
  }, [at, store]);
  if (!shown) return null;
  return (
    <Pointer
      glideMs={PERSON_GLIDE_MS}
      hue={personHue(person)}
      label={person.name}
      ref={pointer}
      roomRight={roomRightOf(store)}
    >
      <Toolbar aria-label={person.name}>
        <span className="flex items-center gap-1 px-1">
          <PersonAvatar name={person.name} picture={person.picture} size={16} />
          <Text variant="meta">{person.name}</Text>
        </span>
      </Toolbar>
    </Pointer>
  );
});

/** Boxes of elements on a screen, as this canvas's frame draws them, asked again as it changes. */
function useBoxes(screen: string | null, nodes: ReadonlyArray<NodeId>): ReadonlyArray<Box> {
  const store = useDesignSessionStore();
  const drawn = useDesignSession((s) => (screen === null ? 0 : (s.drawn.get(screen) ?? 0)));
  const key = nodes.join("\n");
  const [boxes, setBoxes] = useState<ReadonlyArray<Box>>([]);
  useEffect(() => {
    if (screen === null || key === "") {
      setBoxes([]);
      return;
    }
    let live = true;
    // Someone's choice on a page that is its picture wakes it; the boxes last measured stand.
    const ask = () =>
      void store
        .getState()
        .wake(screen)
        .then((port) => port?.looks(key.split("\n")))
        .then((looks) => {
          if (live && looks) setBoxes(looks.map((look) => look.box));
        });
    ask();
    // Moved elements ease to their place: asked again once they stand there.
    const settled = setTimeout(ask, SETTLED_MS);
    return () => {
      live = false;
      clearTimeout(settled);
    };
  }, [drawn, key, screen, store]);
  return boxes;
}

/** Who holds it, said at an element's top left: their face and name, over the element. */
function HeldBy({
  person,
  words,
  at,
}: {
  readonly person: RoomPerson;
  readonly words: string;
  readonly at: { readonly x: number; readonly y: number };
}) {
  return (
    <div
      className="pointer-events-none absolute top-0 left-0"
      style={{ ...worldPoint(at.x, at.y), "--person-hue": personHue(person) } as CSSProperties}
    >
      <div className="-translate-y-full pb-1">
        <Toolbar aria-label={words}>
          <span className="flex items-center gap-1 px-1">
            <PersonAvatar name={person.name} picture={person.picture} size={16} />
            <Text variant="meta">{words}</Text>
          </span>
        </Toolbar>
      </div>
    </div>
  );
}

/**
 * What a person holds: an outline in their colour, the pointer's, never the blue of one's own
 * choice, and their name on it; the text they type, named on it.
 */
const PersonElements = memo(function PersonElements({ person }: { readonly person: RoomPerson }) {
  const place = useDesignSession((s) => {
    const screen = person.here.typing?.s ?? person.here.sel?.s;
    return screen === undefined ? undefined : s.places.get(screen);
  });
  const typing = person.here.typing ?? null;
  const selected = useBoxes(person.here.sel?.s ?? null, person.here.sel?.n ?? []);
  const typed = useBoxes(typing?.s ?? null, typing?.n ?? []);
  const selPlace = useDesignSession((s) =>
    person.here.sel ? s.places.get(person.here.sel.s) : undefined,
  );
  const hue = { "--person-hue": personHue(person) } as CSSProperties;
  const first = selected[0];
  return (
    <>
      {selPlace
        ? selected.map((box, index) => (
            <div
              className="pointer-events-none absolute top-0 left-0 ring-2 ring-person-to"
              key={`sel-${index}`}
              style={{
                ...worldBox({ ...box, x: selPlace.x + box.x, y: selPlace.y + box.y }),
                ...hue,
              }}
            />
          ))
        : null}
      {place && typed[0] ? (
        <HeldBy
          at={{ x: place.x + typed[0].x, y: place.y + typed[0].y }}
          person={person}
          words={`${person.name} is typing here`}
        />
      ) : selPlace && first ? (
        <HeldBy
          at={{ x: selPlace.x + first.x, y: selPlace.y + first.y }}
          person={person}
          words={person.name}
        />
      ) : null}
    </>
  );
});

/** A hand of someone else's Mate, where their canvas says it rests. */
const TheirHand = memo(function TheirHand({
  hand,
  person,
}: {
  readonly hand: RoomHand;
  readonly person: RoomPerson;
}) {
  const store = useDesignSessionStore();
  const pointer = useRef<PointerMotion>(null);
  const shown = useDesignSession((s) => s.places.has(hand.at.s));
  useEffect(() => {
    const motion = pointer.current;
    const world = worldOf(store, hand.at);
    if (!motion || !world) return;
    if (motion.at() === null) motion.set(world.x, world.y);
    else motion.glide(world.x, world.y);
  }, [hand.at, store, shown]);
  if (!shown) return null;
  const face = readMateFace(hand.face);
  const who = `${person.name}'s ${hand.name}`;
  return (
    <Pointer
      colour={`var(--zerops-mate-tint-${face?.tint ?? "sky"})`}
      label={who}
      ref={pointer}
      roomRight={roomRightOf(store)}
    >
      <Toolbar aria-label={who}>
        <span className="flex items-center gap-1 px-1">
          <MateFace shape={face?.shape} size={16} state="working" tint={face?.tint ?? "sky"} />
          <Text variant="meta">{hand.name}</Text>
        </span>
      </Toolbar>
    </Pointer>
  );
});

export const RoomMarks = memo(function RoomMarks({
  people,
}: {
  readonly people: ReadonlyArray<RoomPerson>;
}) {
  return (
    <>
      {people.map((person) => (
        <PersonElements key={`elements-${person.id}`} person={person} />
      ))}
      {people.flatMap((person) =>
        (person.here.hands ?? []).map((hand) => (
          <TheirHand hand={hand} key={`hand-${person.id}-${hand.id}`} person={person} />
        )),
      )}
      {people.map((person) => (
        <PersonPointer key={`pointer-${person.id}`} person={person} />
      ))}
    </>
  );
});

/**
 * The people here, in the canvas's corner beside the Mates drawing: each a press that follows
 * them, the view looking where they look.
 */
export function RoomFaces({ people }: { readonly people: ReadonlyArray<RoomPerson> }) {
  const store = useDesignSessionStore();
  const following = useDesignSession((s) => s.following);
  return people.map((person) => {
    const on = following === followPersonId(person.id);
    const onFollow = (next: string | null) =>
      store.getState().follow(next === null ? null : followPersonId(next));
    return (
      <Tooltip key={person.id}>
        <TooltipTrigger
          render={
            <Button
              aria-label={on ? `Stop following ${person.name}` : `Follow ${person.name}`}
              aria-pressed={on}
              data-pressed={on || undefined}
              onClick={() => onFollow(on ? null : person.id)}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <PersonAvatar name={person.name} picture={person.picture} size={20} />
        </TooltipTrigger>
        <TooltipPopup side="bottom">{on ? `Following ${person.name}` : person.name}</TooltipPopup>
      </Tooltip>
    );
  });
}

/** How long the view takes to come to where the followed person looks, at each word of theirs. */
const FOLLOW_GLIDE_MS = 140;

/**
 * Following a person: the view looks where they look, their middle at the middle of this canvas's
 * free room and at their zoom; the person's own pan, zoom or press lets go, as Escape does.
 */
export function useFollowPerson(people: ReadonlyArray<RoomPerson>) {
  const store = useDesignSessionStore();
  const following = useDesignSession((s) =>
    s.following === null ? null : followedPerson(s.following),
  );
  const person = people.find((one) => one.id === following) ?? null;
  const looks = person?.here.v ?? null;
  // One who left is followed no more.
  useEffect(() => {
    if (following !== null && person === null) store.getState().follow(null);
  }, [following, person, store]);
  useEffect(() => {
    if (!looks) return;
    const world = worldOf(store, looks);
    if (!world) return;
    const { view, viewport, insetLeft, insetRight } = store.getState();
    const zoom = looks.z;
    const to = {
      zoom,
      x: (insetLeft + viewport.width - insetRight) / 2 - world.x * zoom,
      y: viewport.height / 2 - world.y * zoom,
    };
    if (Math.abs(to.x - view.x) < 0.5 && Math.abs(to.y - view.y) < 0.5 && to.zoom === view.zoom)
      return;
    store.getState().glideView(to, FOLLOW_GLIDE_MS);
  }, [looks, store]);
}

/**
 * Offers the person back what somebody else's change took of their recent work (`ownWork`), and says
 * once when one took over or away words they typed here before that (`wordsTakenOver`), naming who
 * where the room or a writer says it.
 */
export function useWordsKept(people: ReadonlyArray<RoomPerson>) {
  const store = useDesignSessionStore();
  // Who was last at each screen (pointing, selecting, typing): a change comes after they let go.
  const lastAt = useRef(new Map<string, string>());
  useEffect(() => {
    for (const person of people) {
      for (const screen of [person.here.typing?.s, person.here.sel?.s, person.here.p?.s]) {
        if (screen !== undefined) lastAt.current.set(screen, person.name);
      }
    }
  }, [people]);
  useEffect(() => {
    const own = new Map<string, { text: string; words: OwnWords }>();
    // A words clash the server tells for a file is the one line for it: this check's own line
    // waits a moment (the clash comes just before or after the files) and stands down for it.
    const clashedAt = new Map<string, number>();
    const waiting = new Map<string, ReturnType<typeof setTimeout>>();
    let was = store.getState();
    const unsubscribe = store.subscribe((state) => {
      const before = was;
      was = state;
      if (
        state.clashes &&
        state.clashes !== before.clashes &&
        state.clashes.seq !== before.clashes?.seq
      ) {
        const { list, asides } = state.clashes;
        for (const { file } of list) {
          // Any clash of a file is its one line; the words check stands down for it.
          clashedAt.set(file, performance.now());
          clearTimeout(waiting.get(file));
          waiting.delete(file);
        }
        const { mine, news } = clashWords(list, state.screenName, state.personId, asides);
        // Whoever is overruled is offered their own back; to anybody else it is news.
        for (const { file, ...words } of mine) {
          const change = asides.find((aside) => aside.file === file);
          if (change) state.offerBack({ ...words, change });
          else news.push(words.line);
        }
        if (news.length > 0) state.say(news.join("\n"));
      }
      const later = (file: string, tell: () => void) => {
        if (performance.now() - (clashedAt.get(file) ?? -Infinity) < CLASH_WINDOW_MS) return;
        clearTimeout(waiting.get(file));
        waiting.set(
          file,
          setTimeout(() => {
            waiting.delete(file);
            tell();
          }, CLASH_WINDOW_MS),
        );
      };
      const offered = state.taken === before.taken ? [] : state.taken;
      for (const { who, met, was: lost, ...change } of offered) {
        const { file } = change;
        const by = who.length > 0 ? names(who) : (lastAt.current.get(file) ?? "Someone");
        later(file, () => {
          const now = store.getState();
          const text = now.files.get(file)?.text;
          if (text === undefined ? change.theirs === "" : asideStands(change, text))
            now.offerBack({ ...takenWords({ file, met, was: lost }, now.screenName, by), change });
        });
      }
      if (state.files === before.files && state.ownTexts === before.ownTexts) return;
      for (const [file, text] of state.ownTexts) {
        if (before.ownTexts.get(file) === text) continue;
        const prior = before.files.get(file)?.text ?? null;
        own.set(file, { text, words: wordsAfterOwn(own.get(file), prior, text) });
      }
      for (const [file, mine] of own) {
        const now = state.files.get(file)?.text;
        if (now === undefined || now === mine.text || now === state.ownTexts.get(file)) continue;
        const { taken, kept } = wordsTakenOver(
          readScreen(mine.text),
          mine.words,
          readScreen(now),
          state.screenName(file),
        );
        if (kept.size === 0) own.delete(file);
        else own.set(file, { text: now, words: kept });
        // An earlier state brought back is said as that, once for the whole design.
        if (state.files.get(file)?.back !== undefined) continue;
        if (offered.some((one) => one.file === file)) continue;
        const who = changedBy(state, file) ?? lastAt.current.get(file) ?? null;
        const line = wordsTakenLine(who, taken);
        if (line) later(file, () => store.getState().say(line));
      }
    });
    return () => {
      unsubscribe();
      for (const timer of waiting.values()) clearTimeout(timer);
    };
  }, [store]);
}
