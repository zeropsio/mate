/**
 * A picture element's crop row: Crop puts its handles on the canvas; while it is cropped, its zoom
 * as a number, Reset and Done. The crop is the picture's own CSS (`crop.logic.ts`).
 */
import { CropIcon, RotateCcwIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { ScrubField } from "~/components/ui/scrub-field";

import { useDesignSessionStore } from "../designSession";
import { sharedOf, styleEdit } from "../inspector/inspector.logic";
import { IconPress, InspectorRow, type InspectorHands } from "../inspector/InspectorParts";
import { MAX_CROP_ZOOM, NO_CROP, readCrop, writeCrop, type Crop } from "./crop.logic";
import { CropHandles } from "./CropHandles";
import { endCrop, startCrop, useCropping } from "./pictureActs";

export function PictureCrop({
  hands,
  screen,
}: {
  readonly hands: InspectorHands;
  readonly screen: string;
}) {
  const store = useDesignSessionStore();
  const only = hands.elements.length === 1 ? hands.elements[0] : undefined;
  const node = only?.node.id ?? null;
  const cropping = useCropping(store, screen, node);
  // The box as laid out.
  const size = {
    width: Number.parseFloat(only?.computed.width ?? "") || (only?.box.width ?? 0),
    height: Number.parseFloat(only?.computed.height ?? "") || (only?.box.height ?? 0),
  };
  const radius = Number.parseFloat(only?.computed["border-top-left-radius"] ?? "") || 0;
  const crop =
    only === undefined
      ? null
      : readCrop(only.computed.scale, only.computed["transform-origin"], size);
  const same = sharedOf(hands.elements, (element) => element.computed.scale ?? "none");
  const set = (next: Crop | null, final: boolean) => {
    const edit = styleEdit(hands.elements, writeCrop(next, radius));
    if (final) {
      hands.edit(edit);
      hands.preview(null);
    } else hands.preview(edit);
  };
  if (only === undefined || node === null) return null;
  return (
    <>
      {cropping && hands.mayEdit ? (
        <CropHandles crop={crop ?? NO_CROP} node={node} onSet={set} screen={screen} size={size} />
      ) : null}
      {/* Its words above, so its zoom has the room to say 150 %. */}
      <InspectorRow above="Crop">
        {cropping ? (
          <>
            <ScrubField
              disabled={!hands.mayEdit}
              label={<CropIcon />}
              max={MAX_CROP_ZOOM * 100}
              min={100}
              name="Zoom inside its box"
              onCommit={(value) =>
                set({ ...(crop ?? NO_CROP), zoom: Number.parseFloat(value) / 100 }, true)
              }
              onPreview={(value) =>
                value === null
                  ? hands.preview(null)
                  : set({ ...(crop ?? NO_CROP), zoom: Number.parseFloat(value) / 100 }, false)
              }
              unit="%"
              value={same === null ? null : `${Math.round((crop?.zoom ?? 1) * 100)}%`}
            />
            <IconPress
              disabled={!hands.mayEdit || crop === null}
              icon={<RotateCcwIcon />}
              name="Show it whole"
              onPress={() => set(null, true)}
            />
            <Button onClick={() => endCrop(store)} size="xs" variant="secondary">
              Done
            </Button>
          </>
        ) : (
          <Button
            className="min-w-0 flex-1 justify-start"
            disabled={!hands.mayEdit}
            onClick={() => startCrop(store, screen, node)}
            size="xs"
            variant="secondary"
          >
            <CropIcon />
            {crop === null ? "Whole picture" : `Cropped to ${Math.round((1 / crop.zoom) * 100)} %`}
          </Button>
        )}
      </InspectorRow>
    </>
  );
}
