/**
 * The layers, components and variables float over the canvas's left edge under the corner bar: the
 * canvas keeps its width, so no screen moves when they come or go, and a fit keeps clear of them
 * (`insetLeft`). Dragged by its far edge it grows as wide as its names need, and is as wide the
 * next time.
 */
import { useEffect, useMemo } from "react";

import { THEME_FILE, designFileKind } from "@t3tools/shared/design/format";

import { Card } from "~/components/ui/card";
import { useResizableWidth } from "~/hooks/useResizableWidth";

import { useDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { SystemColumn } from "../system/SystemColumn";
import { LayerPicturesContext, type LayerPictures } from "./LayerRows";

const WIDTH = { least: 240, most: 560, first: 264 } as const;
/** The float stands 12 px from the canvas's edge and keeps 12 px clear of what a fit shows. */
const ROOM = 24;

/** One row the height of the room: a long list scrolls inside its card. */
const ONE_ROW = { gridTemplateRows: "minmax(0, 1fr)" } as const;

export function LayersFloat({ assets }: { readonly assets: DesignSource["assets"] }) {
  const shown = useDesignSession((s) => s.layersOpen);
  const setInsetLeft = useDesignSession((s) => s.setInsetLeft);
  const files = useDesignSession((s) => s.files);
  const { width, handlers } = useResizableWidth({
    storageKey: "t3code:design-layers-width",
    defaultWidth: WIDTH.first,
    minWidth: WIDTH.least,
    maxWidth: WIDTH.most,
    edge: "right",
  });
  const refit = useDesignSession((s) => s.refit);
  useEffect(() => {
    setInsetLeft(shown ? width + ROOM : 0);
    // A view that still follows the design makes room for the column; one the person set stays.
    refit();
  }, [shown, width, setInsetLeft, refit]);
  useEffect(() => () => setInsetLeft(0), [setInsetLeft]);
  const pictures = useMemo((): LayerPictures => {
    const parts = new Map<string, string>();
    for (const file of files.values()) {
      if (designFileKind(file.file) === "part") parts.set(file.file, file.text);
    }
    return {
      theme: files.get(THEME_FILE)?.text ?? null,
      parts,
      assetUrl: (reference) => assets.get(reference.replace(/^\.\//u, ""))?.url ?? null,
    };
  }, [assets, files]);
  if (!shown) return null;
  return (
    <div
      className="absolute top-14 bottom-14 left-3 grid max-w-[calc(100%-1.5rem)] animate-arrive motion-reduce:animate-none"
      data-canvas-chrome
      data-layers
      style={{ ...ONE_ROW, width }}
    >
      <Card variant="float">
        <LayerPicturesContext value={pictures}>
          <SystemColumn />
        </LayerPicturesContext>
      </Card>
      <div
        aria-label="Width of the layers"
        aria-orientation="vertical"
        className="absolute inset-y-3 -right-1.5 w-3 cursor-col-resize touch-none"
        role="separator"
        {...handlers}
      />
    </div>
  );
}
