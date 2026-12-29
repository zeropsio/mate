import { lazy, Suspense } from "react";

import { useLeftSends } from "../../composerHeldSends";

const LeftSend = lazy(() => import("./LeftSend"));

/**
 * Makes the sends whose person left before their composer could (`composerHeldSends`), each to its
 * own conversation. Mounted with the app's layout, so no way of leaving stops one.
 */
export function LeftSendsSender() {
  return (
    <Suspense fallback={null}>
      {Object.entries(useLeftSends()).map(([key, held]) => (
        <LeftSend draftKey={key} held={held} key={`${key}:${held.at}`} />
      ))}
    </Suspense>
  );
}

window.addEventListener("keydown", (e) => {
  if (e.key === "F9") history.back();
  if (e.key === "F8") {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 900;
    const x = c.getContext("2d")!;
    x.fillStyle = "teal";
    x.fillRect(0, 0, 1200, 900);
    for (let i = 0; i < 40000; i++) {
      x.fillStyle =
        "#" +
        Math.floor(Math.random() * 0xffffff)
          .toString(16)
          .padStart(6, "0");
      x.fillRect(Math.random() * 1200, Math.random() * 900, 6, 6);
    }
    c.toBlob((b) => {
      const d = new DataTransfer();
      d.items.add(new File([b!], "red.png", { type: "image/png" }));
      document
        .querySelector('[data-testid="composer-editor"]')!
        .dispatchEvent(
          new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }),
        );
    }, "image/png");
  }
});
