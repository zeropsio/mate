/**
 * The inspector head's press for pictures the Mate makes: with a picture or an empty box selected,
 * the picture acts the coding agent behind the composer can do. Each puts its ask in the composer
 * beside the canvas's chip; nothing is sent from here.
 */
import { ImagePlusIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { actById, pictureTarget, type CanvasActHost } from "../canvas/canvasActs";
import { useDesignSession, useDesignSessionStore } from "../designSession";

/** Made here first (crop, shapes), then asked of the Mate. */
const PICTURE_ACT_IDS = [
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
        {acts.map((act) => (
          <MenuItem key={act.id} onClick={() => act.run(store, host)}>
            {act.name}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
