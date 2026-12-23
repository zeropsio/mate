/** A design's first screens, small: the first fills the picture, the next two stand beside it. */
import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";
import { useMemo } from "react";

import type { DesignLibrary } from "../source";
import { assetUrlOf, composeLibraryOf, designScreens } from "./designFiles";
import { ScreenPicture } from "./ScreenPicture";

export function DesignPicture(props: {
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
  readonly library?: DesignLibrary | null | undefined;
}) {
  const design = useMemo(() => designScreens(props.files), [props.files]);
  const library = useMemo(() => composeLibraryOf(props.library), [props.library]);
  const assetUrl = useMemo(() => assetUrlOf(props.assets), [props.assets]);
  const shown = design.screens.slice(0, 3).flatMap((file) => {
    const text = props.files.get(file)?.text;
    return text === undefined ? [] : [{ file, text }];
  });
  if (shown.length === 0) return null;
  const picture = (entry: { file: string; text: string }) => (
    <ScreenPicture
      assetUrl={assetUrl}
      className="size-full"
      key={entry.file}
      library={library}
      parts={design.parts}
      text={entry.text}
      theme={design.theme}
      title={readScreen(entry.text).head.title}
    />
  );
  const [first, ...rest] = shown;
  if (rest.length === 0) return picture(first!);
  return (
    <span className="grid size-full grid-cols-[2fr_1fr] gap-px bg-border">
      {picture(first!)}
      <span
        className="grid min-h-0 gap-px"
        style={{ gridTemplateRows: `repeat(${String(rest.length)}, 1fr)` }}
      >
        {rest.map(picture)}
      </span>
    </span>
  );
}
