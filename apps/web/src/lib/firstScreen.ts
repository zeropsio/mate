/**
 * One word, said once in a page's life: the first screen stands, so code no one waits for may load
 * now. The screen itself says it: the overview with its first filled row (`cardRowFill.ts`), a
 * conversation with its painted messages, any other page once its route has resolved
 * (`firstScreenCode.ts`).
 */
let stands = false;
const waiting: Array<() => void> = [];

export function firstScreenStands(): void {
  if (stands) return;
  stands = true;
  for (const then of waiting.splice(0)) then();
}

/** Runs `then` when the first screen stands, or at once if it already does. */
export function whenFirstScreenStands(then: () => void): void {
  if (stands) then();
  else waiting.push(then);
}

/** Runs `then` in an idle moment after the first screen stands. */
export function idleAfterFirstScreen(then: () => void): void {
  whenFirstScreenStands(() => {
    if (typeof window.requestIdleCallback === "function")
      window.requestIdleCallback(then, { timeout: 2_000 });
    else window.setTimeout(then, 0);
  });
}
