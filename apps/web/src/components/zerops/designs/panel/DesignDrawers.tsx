/** Who drew a design last, as faces: a person's disc, a Mate's face, at most three. */
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace, PersonAvatar } from "~/components/zerops/primitives";
import type { DesignDrawer } from "~/zerops/designs/useDesign";

const SHOWN = 3;

export function DesignDrawers({ by }: { readonly by: ReadonlyArray<DesignDrawer> }) {
  if (by.length === 0) return null;
  const said = `Drawn by ${by.map((one) => one.name).join(", ")}`;
  return (
    <Tooltip>
      <TooltipTrigger render={<span aria-label={said} className="flex -space-x-1" role="img" />}>
        {by
          .slice(0, SHOWN)
          .map((one) =>
            one.kind === "mate" ? (
              <MateFace key={one.id} size={20} state="idle" tint={one.face} />
            ) : (
              <PersonAvatar key={one.id} name={one.name} picture={one.picture} size={20} />
            ),
          )}
      </TooltipTrigger>
      <TooltipPopup>{said}</TooltipPopup>
    </Tooltip>
  );
}
