/**
 * The inspector head's press for pictures: with a picture or an empty box selected, what is made
 * here (crop, shapes), then what the Mate makes, grouped by who draws it: this conversation's agent,
 * another of the Mate's for one ask, or, with none that draws, the sign-in of one that does. Each
 * ask goes in the composer beside the canvas's chip; nothing is sent from here.
 */
import { ImagePlusIcon } from "lucide-react";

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
import { useDesignSession, useDesignSessionStore } from "../designSession";
import {
  PICTURE_SIGN_INS,
  pictureRoute,
  type PictureAct,
  type PictureRoute,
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

/** A photo of the person's own first, then made here (crop, shapes), then asked of the Mate. */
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

export function MakePicture({ host }: { readonly host: CanvasActHost }) {
  const store = useDesignSessionStore();
  // Read again whenever what the selection is to a picture changes, as a word.
  useDesignSession((s) => {
    const target = pictureTarget(s);
    return s.mayEdit && target !== null
      ? `${target.kind}:${"file" in target ? target.file : ""}`
      : "";
  });
  const session = store.getState();
  const acts = PICTURE_ACT_IDS.flatMap((id) => {
    const act = actById(id);
    return act && (act.offered?.(host, session) ?? true) && act.can(session) ? [act] : [];
  });
  if (acts.length === 0) return null;
  const groups = new Map<string, { route: PictureRoute; acts: typeof acts }>();
  for (const act of acts) {
    const mate = MATE_ACTS[act.id];
    const route: PictureRoute =
      mate === undefined || host.agent === undefined
        ? { kind: "here" }
        : pictureRoute(mate, host.agent.pictures, host.agent.drawers);
    const key = groupOf(route);
    const group = groups.get(key) ?? { route, acts: [] };
    groups.set(key, { route, acts: [...group.acts, act] });
  }
  const signIn = host.agent?.signIn;
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger render={<Button aria-label="Pictures" size="icon-sm" variant="ghost" />} />
          }
        >
          <ImagePlusIcon aria-hidden />
        </TooltipTrigger>
        <TooltipPopup side="bottom">Picture</TooltipPopup>
      </Tooltip>
      <MenuPopup align="end" side="bottom">
        {/* What this conversation's agent does stands first; others' and the sign-in after. */}
        {[...groups.entries()]
          .toSorted(([a], [b]) => Number(a !== "") - Number(b !== ""))
          .map(([key, { route, acts: rows }], index) => (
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
      </MenuPopup>
    </Menu>
  );
}
