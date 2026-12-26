import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { LiveFrameViewer } from "./LiveFrameViewer";

// witness: apps/web/src/components/zerops/LiveFrameViewer.tsx | role="application" → role="img"
it("MN-PICTURE-KEYS: What is typed on the picture of an app is the picture's, as on the design canvas; breaks: the letters start a message to the Mate and never reach the app", () => {
  const markup = renderToStaticMarkup(
    createElement(LiveFrameViewer, {
      alt: "TextEdit",
      boxClassName: "",
      frame: { mimeType: "image/jpeg", data: "", width: 4, height: 3 },
      inputDisabled: false,
      inputLabel: "TextEdit: click or type to use it",
      onKey: () => {},
      onPointer: () => {},
    }),
  );
  // The mark `shouldTypeToFocusComposer` leaves the keys to.
  expect(/<canvas[^>]*role="application"/.test(markup)).toBe(true);
});
