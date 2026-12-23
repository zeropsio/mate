/**
 * The design's own fonts loaded into this app's document, each under a name of its own
 * (`sampleFamily`), so a list of fonts can draw a family's name in the family itself. The screens
 * load them by themselves from the theme file; this is only for the app's own lists.
 */
import { THEME_FILE } from "@t3tools/shared/design/format";
import { fontFaces } from "@t3tools/shared/design/fonts";
import { useEffect } from "react";
import { useStore } from "zustand";

import type { DesignSessionStore } from "../designSession";
import { sampleFamily } from "./designFonts";

export function useDesignFontFaces(session: DesignSessionStore) {
  const theme = useStore(session, (s) => s.files.get(THEME_FILE)?.text ?? "");
  useEffect(() => {
    if (typeof FontFace === "undefined") return;
    const loaded: FontFace[] = [];
    for (const face of fontFaces(theme)) {
      const url = session.getState().assetUrl(face.file);
      if (url === null) continue;
      const font = new FontFace(sampleFamily(face.family), `url(${JSON.stringify(url)})`, {
        weight: face.weight,
        style: face.style,
      });
      document.fonts.add(font);
      loaded.push(font);
      // A file that does not load leaves its sample in the list's own font.
      void font.load().catch(() => undefined);
    }
    return () => {
      for (const font of loaded) document.fonts.delete(font);
    };
  }, [session, theme]);
}
