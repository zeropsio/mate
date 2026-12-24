/**
 * What a message points at on a design's canvas, drawn as the composer and a sent message show it,
 * over the checkout design's own pages. Fixtures only.
 */
import { Card } from "~/components/ui/card";
import { MessageBubble } from "~/components/ui/message-bubble";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { PointedThingView } from "~/components/zerops/designs/panel/PointedThing";

import { CHECKOUT_PATH, PANEL_DESIGN_FILES } from "./designs.screens.fixtures";

const FILES = PANEL_DESIGN_FILES[CHECKOUT_PATH]!;
const NO_ASSETS: ReadonlyMap<string, { readonly url: string }> = new Map();

export interface PointedScene {
  readonly where: "box" | "sent";
  /** The chat's width; none: wide. */
  readonly width?: number;
  readonly label: string;
  readonly file: string | null;
  readonly fresh?: boolean;
  readonly picture?: boolean;
}

/** The thing above a message box's words, or on top of a sent message's words. */
export function PointedSceneView(scene: PointedScene) {
  const thing = (
    <PointedThingView
      design={scene.file === null ? null : { files: FILES, assets: NO_ASSETS, file: scene.file }}
      designName={scene.fresh ? "Harbour swim" : "Checkout"}
      fresh={scene.fresh === true}
      label={scene.label}
      {...(scene.where === "box" ? { onRemove: () => undefined } : { onOpen: () => undefined })}
    />
  );
  return (
    <div className="p-6" style={{ width: scene.width ?? 760 }}>
      {scene.where === "box" ? (
        <Card size="md">
          <div className="mb-3">{thing}</div>
          <Text render={<p />} variant="description">
            {scene.fresh ? "Tell Hana what to draw" : "Describe what you want to build or change…"}
          </Text>
        </Card>
      ) : (
        <div className="flex justify-end">
          <MessageBubble>
            <div className="mb-2 flex flex-wrap gap-3">{thing}</div>
            {scene.picture ? (
              // As a message draws a picture its sender attached (`MessagePictures`).
              <PictureFrame className="mb-2 w-fit" size="control">
                <img alt="" className="block h-20" src="/design-fixtures/status-phone.svg" />
              </PictureFrame>
            ) : null}
            Make this bigger and warmer, it should invite people in.
          </MessageBubble>
        </div>
      )}
    </div>
  );
}

export const pointedScenes = {
  "box-one": { where: "box", label: "Headline in Home", file: "home.html" },
  "box-narrow": { where: "box", width: 320, label: "3 things in Home", file: "home.html" },
  "box-long": {
    where: "box",
    width: 420,
    label: "In the box: two loaves, four rolls, six cookies and a small jar of jam in Home",
    file: "home.html",
  },
  "box-new": { where: "box", label: "Harbour swim", file: null, fresh: true },
  "sent-one": { where: "sent", label: "Headline in Home", file: "home.html", picture: true },
  "sent-seven": { where: "sent", width: 320, label: "7 things in Bag", file: "cart.html" },
  "sent-gone": { where: "sent", label: "Hero in Welcome", file: null },
} as const satisfies Record<string, PointedScene>;
