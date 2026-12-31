/**
 * The inspector head's press for pictures: with a picture or an empty box selected, what is made
 * here (crop, shapes), then what the Mate makes, grouped by who draws it: this conversation's agent,
 * another of the Mate's for one ask, or, with none that draws, the sign-in of one that does. Each
 * ask goes in the composer beside the canvas's chip; nothing is sent from here.
 *
 * Where the Mate makes pictures and videos on a key itself (`made`), those rows stand in a group of
 * their own, under the key that pays, and open the make card under this press: the key does what
 * this conversation's agent would be asked for, with no turn, so its rows give way to them. Where
 * another of the Mate's agents makes them too, for one ask, one of the two lists stands, said once
 * by who makes it, and the other is one press away, as a call's key is.
 */
import { ImagePlusIcon } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";

import { VoiceCardSurface } from "~/components/voice/VoiceSetUp";
import { madeTitle, nearestRatio, type CardAct, type CardKind } from "~/zerops/made/madeStanding";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { actById, pictureTarget, type CanvasActHost } from "../canvas/canvasActs";
import type { DesignMaker } from "../agent";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { idOfElement } from "../elementIds";
import { MadeCard } from "./MadeCard";
import { madeAgain } from "./MakingBoxes";
import {
  PICTURE_SIGN_INS,
  pictureRoute,
  type PictureAct,
  type PictureRoute,
  widerFit,
} from "./pictures.logic";

/** The Mate's picture acts by their act's id: the ones a route decides who draws. */
const MATE_ACTS: Readonly<Record<string, PictureAct>> = {
  "picture-picture": "picture",
  "picture-drawing": "drawing",
  "picture-another": "another",
  "picture-cutout": "cutout",
  "picture-wider": "wider",
  "picture-edit": "edit",
};

const SIGN_IN_NAMES = { codex: "Codex", antigravity: "Antigravity" } as const;

/** The group a route's rows stand under, by who draws them. */
const groupOf = (route: PictureRoute): string =>
  route.kind === "here"
    ? ""
    : route.kind === "sign-in"
      ? "sign-in"
      : `${route.kind}:${route.drawer.instanceId}`;

/**
 * A photo of the person's own first, then made here (crop, shapes), then asked of the Mate. Edit
 * photo stands beside this press in words (`EditPhoto`), so not in it again.
 */
const PICTURE_ACT_IDS = [
  "picture-own",
  "picture-crop",
  "picture-shapes",
  "picture-picture",
  "picture-drawing",
  "picture-another",
  "picture-cutout",
  "picture-wider",
  "picture-edit",
];

/** The rows the key makes, by what the selection is: a box takes new ones, a picture its own acts. */
const MADE_ROWS: ReadonlyArray<{
  readonly kind: CardKind;
  readonly act: CardAct;
  readonly onPicture: boolean | "both";
}> = [
  { kind: "picture", act: "new", onPicture: "both" },
  { kind: "picture", act: "another", onPicture: true },
  { kind: "picture", act: "change", onPicture: true },
  { kind: "picture", act: "wider", onPicture: true },
  { kind: "picture", act: "cutout", onPicture: true },
  { kind: "video", act: "new", onPicture: false },
  { kind: "video", act: "alive", onPicture: true },
];

/** A Mate's act the key makes in its place: all but the agent's own drawing. */
const KEY_MAKES = new Set<string>([
  "picture-picture",
  "picture-another",
  "picture-cutout",
  "picture-wider",
  "picture-edit",
]);

export function MakePicture({ host }: { readonly host: CanvasActHost }) {
  const store = useDesignSessionStore();
  const press = useRef<HTMLButtonElement>(null);
  const made = host.agent?.made;
  const [card, setCard] = useState<{ kind: CardKind; act: CardAct } | null>(
    made?.shown === undefined ? null : { kind: made.shown.kind, act: made.shown.act },
  );
  // Where both a key and another agent make the Mate's pictures, the one the person turned to.
  const [chosen, setChosen] = useState<"key" | "agent" | null>(null);
  // A failed box's Try again chose the box: its card opens here, asked before or after this came.
  useEffect(() => {
    const open = () => {
      const kind = madeAgain.take(store);
      if (kind !== null) setCard({ kind, act: "new" });
    };
    open();
    return madeAgain.hear(open);
  }, [store]);
  // Read again whenever what the selection is to a picture changes, as a word.
  useDesignSession((s) => {
    const target = pictureTarget(s);
    return s.mayEdit && target !== null
      ? `${target.kind}:${"file" in target ? target.file : ""}`
      : "";
  });
  const session = store.getState();
  const target = pictureTarget(session);
  const acts = PICTURE_ACT_IDS.flatMap((id) => {
    const act = actById(id);
    return act && (act.offered?.(host, session) ?? true) && act.can(session) ? [act] : [];
  });
  const onPicture = target !== null && target.kind !== "box" && target.file !== null;
  const madeRows =
    made === undefined || !session.mayEdit || target === null
      ? []
      : MADE_ROWS.filter((row) => row.onPicture === "both" || row.onPicture === onPicture);
  if (acts.length === 0 && madeRows.length === 0) return null;
  const pictureOffer = made?.offerOf("picture") ?? null;
  const groups = new Map<string, { route: PictureRoute; acts: typeof acts }>();
  for (const act of acts) {
    const mate = MATE_ACTS[act.id];
    const route: PictureRoute =
      mate === undefined || host.agent === undefined
        ? { kind: "here" }
        : pictureRoute(mate, host.agent.pictures, host.agent.drawers);
    // The key makes it with no turn: this conversation's agent is not asked, nor a sign-in
    // offered; another of the Mate's agents keeps its own group, for one ask.
    if (
      made !== undefined &&
      KEY_MAKES.has(act.id) &&
      (route.kind === "here" || route.kind === "sign-in")
    )
      continue;
    const key = groupOf(route);
    const group = groups.get(key) ?? { route, acts: [] };
    groups.set(key, { route, acts: [...group.acts, act] });
  }
  const signIn = host.agent?.signIn;
  const keyPays = pictureOffer !== null && pictureOffer.payer !== null;
  const keyWords = !keyPays
    ? "a key"
    : pictureOffer.payer === "own"
      ? "your key"
      : `${pictureOffer.organization}’s key`;
  const keyRows = made !== undefined && madeRows.length > 0;
  // Another of the Mate's agents, for one ask, that makes what the key makes too.
  const drawer = keyRows
    ? ([...groups.values()].flatMap(({ route, acts: rows }) =>
        (route.kind === "with" || route.kind === "blocked") &&
        rows.some((act) => KEY_MAKES.has(act.id))
          ? [route.drawer]
          : [],
      )[0] ?? null)
    : null;
  // Two make the same pictures: one list, said once by who makes it, the other a press away. The
  // key first where it pays, as it is with no turn; else the agent that can now.
  const source = drawer === null ? null : (chosen ?? (keyPays ? "key" : "agent"));
  const shownGroups = [...groups.entries()]
    .filter(
      ([, { route }]) => source !== "key" || (route.kind !== "with" && route.kind !== "blocked"),
    )
    .toSorted(([a], [b]) => Number(a !== "") - Number(b !== ""));
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={<Button aria-label="Pictures" ref={press} size="icon-sm" variant="ghost" />}
            />
          }
        >
          <ImagePlusIcon aria-hidden />
        </TooltipTrigger>
        <TooltipPopup side="bottom">Picture</TooltipPopup>
      </Tooltip>
      <MenuPopup align="end" side="bottom">
        {/* What this conversation's agent does stands first; others' and the sign-in after. */}
        {shownGroups.map(([key, { route, acts: rows }], index) => (
          <MenuGroup key={key}>
            {index === 0 ? null : <MenuSeparator />}
            {route.kind === "here" ? null : (
              <MenuGroupLabel>
                {route.kind === "with"
                  ? `${route.drawer.name} draws these, for this one ask`
                  : route.kind === "blocked"
                    ? `${route.drawer.name} draws these, in a conversation of its own`
                    : "No agent of this Mate makes pictures"}
              </MenuGroupLabel>
            )}
            {route.kind === "sign-in"
              ? PICTURE_SIGN_INS.map((agent) => (
                  <MenuItem
                    disabled={signIn === undefined}
                    key={agent}
                    onClick={() => signIn?.(agent)}
                  >
                    {`Sign in ${SIGN_IN_NAMES[agent]}`}
                  </MenuItem>
                ))
              : rows.map((act) => (
                  <MenuItem key={act.id} onClick={() => act.run(store, host)}>
                    {act.name}
                  </MenuItem>
                ))}
          </MenuGroup>
        ))}
        {!keyRows || source === "agent" ? null : (
          <MenuGroup>
            {shownGroups.length === 0 ? null : <MenuSeparator />}
            <MenuGroupLabel>{`On ${keyWords}`}</MenuGroupLabel>
            {madeRows.map((row) => (
              <MenuItem key={`${row.kind}-${row.act}`} onClick={() => setCard(row)}>
                {`${madeTitle(row.kind, row.act)}…`}
              </MenuItem>
            ))}
          </MenuGroup>
        )}
        {drawer === null ? null : (
          <MenuGroup>
            <MenuSeparator />
            {/* The list changes in place: the menu stays open on the other's rows. */}
            <MenuItem
              closeOnClick={false}
              onClick={() => setChosen(source === "key" ? "agent" : "key")}
            >
              {source === "key" ? `Ask ${drawer.name} instead` : `Use ${keyWords} instead`}
            </MenuItem>
          </MenuGroup>
        )}
      </MenuPopup>
      {made === undefined || card === null ? null : (
        <MadeSurface
          act={card.act}
          anchor={press}
          kind={card.kind}
          made={made}
          onClose={() => setCard(null)}
        />
      )}
    </Menu>
  );
}

/** The make card under the Picture press, for the box selected now. */
function MadeSurface({
  made,
  kind,
  act,
  anchor,
  onClose,
}: {
  readonly made: DesignMaker;
  readonly kind: CardKind;
  readonly act: CardAct;
  readonly anchor: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
}) {
  const ratio = useDesignSession((s) => {
    if (s.selection.kind !== "nodes" || s.selection.nodes.length !== 1) return "1:1";
    const box = s.boxes.get(s.selection.screen)?.[s.selection.nodes[0]!];
    return box === undefined ? "1:1" : nearestRatio(box.width, box.height);
  });
  // The box as measured, and the room its place leaves it from its left edge: what a wider picture
  // is wider than, and how far the box grows with it (`widerFit`).
  const measured = useDesignSession((s) => {
    if (s.selection.kind !== "nodes" || s.selection.nodes.length !== 1) return "";
    const node = s.selection.nodes[0]!;
    const boxes = s.boxes.get(s.selection.screen);
    const own = boxes?.[node];
    if (own === undefined || !(own.height > 0)) return "";
    const tree = s.tree(s.selection.screen);
    const parent = tree?.nodes.get(node)?.parent ?? null;
    const place = parent === null ? undefined : boxes?.[parent];
    const right =
      place === undefined ? (tree?.head.width ?? own.x + own.width) : place.x + place.width;
    return `${String(own.width)} ${String(own.height)} ${String(Math.max(own.width, right - own.x))}`;
  });
  const [boxWidth, boxHeight, room] = measured === "" ? [] : measured.split(" ").map(Number);
  // The box by its lasting id: the Mate finds it there however the page moved meanwhile.
  const box = useDesignSession((s) =>
    s.selection.kind !== "nodes" || s.selection.nodes.length !== 1
      ? null
      : `${s.selection.screen}\u0000${idOfElement(s, s.selection.screen, s.selection.nodes[0]!) ?? ""}`,
  );
  const [screen, element] = (box ?? "\u0000").split("\u0000") as [string, string];
  const from = useDesignSession((s) => {
    const target = pictureTarget(s);
    return target === null || target.kind === "box" || target.file === null
      ? null
      : s.assetUrl(target.file.replace(/^\.\//u, ""));
  });
  return (
    <VoiceCardSurface
      anchor={anchor}
      label={madeTitle(kind, act)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      side="bottom"
    >
      <MadeCard
        act={act}
        draft={made.shown?.kind === kind && made.shown.act === act ? made.shown.draft : undefined}
        from={from}
        key={`${kind}-${act}`}
        kind={kind}
        offer={made.offerOf(kind)}
        presses={{
          ask: made.presses.ask,
          takeBack: made.presses.takeBack,
          letIt: () => made.presses.letIt(kind),
          check: () => made.presses.check(kind),
          saveKey: (provider, key, who) => made.presses.saveKey(kind, provider, key, who),
          make: (ask) =>
            element === ""
              ? Promise.resolve({
                  words: "The box is being read: try again in a moment.",
                  unconfirmed: false,
                })
              : made.presses
                  .make({
                    ...ask,
                    act: ask.kind === "video" || ask.act === "alive" ? "video" : ask.act,
                    screen,
                    element,
                    ...(ask.act === "wider" && boxWidth !== undefined
                      ? {
                          fit: widerFit({ width: boxWidth, height: boxHeight! }, room!, ask.ratio),
                        }
                      : {}),
                  })
                  .then((failure) => {
                    if (failure === null) onClose();
                    return failure;
                  }),
        }}
        boxRatio={boxWidth === undefined ? undefined : boxWidth / boxHeight!}
        ratio={ratio}
      />
    </VoiceCardSurface>
  );
}
