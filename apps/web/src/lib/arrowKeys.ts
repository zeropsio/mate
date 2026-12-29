/**
 * `data-arrow-keys` on the document: the person steps by arrow keys, from the first such key to the
 * next press. On a tablet with a keyboard a list's item in hand lights only then (`foundation.css`).
 */
export function followArrowKeys(): void {
  const root = document.documentElement;
  const mark = (on: boolean) => root.toggleAttribute("data-arrow-keys", on);
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key.startsWith("Arrow")) mark(true);
    },
    { capture: true },
  );
  window.addEventListener("pointerdown", () => mark(false), { capture: true });
}
