import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import bubbleStates from "~/design/work/bubble.states";

// witness: apps/web/src/components/zerops/work/WorkBubble.tsx | {showCount ? <Badge count>{count}</Badge> : null} → {showCount ? <Badge count>{waits}</Badge> : null}
it("WK9: The bubble's phase counts include work that does not wait for the reader", () => {
  const markup = renderToStaticMarkup(bubbleStates["bubble-several"]);
  const counts = Array.from(markup.matchAll(/<button\b[^>]*>.*?<\/button>/gu), ([button]) => {
    const count = /<span\b[^>]*data-slot="badge"[^>]*>(\d+)<\/span>/u.exec(button)?.[1];
    return count === undefined ? undefined : Number(count);
  });
  expect(counts).toEqual([3, 2, 1, undefined]);
});
