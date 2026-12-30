/** Whole seconds left of `seconds` since the secret was shown at `shownAtMs`; never below 0. */
export function secretSecondsLeft(seconds: number, shownAtMs: number, nowMs: number): number {
  return Math.max(0, seconds - Math.floor((nowMs - shownAtMs) / 1000));
}

type SecretPage = EventTarget & Pick<Document, "visibilityState" | "hasFocus">;

export function canShowSecret(page: SecretPage) {
  return page.visibilityState !== "hidden" && page.hasFocus();
}

export function watchSecret(browser: EventTarget, page: SecretPage, hide: () => void) {
  let active = true;
  const stop = () => {
    active = false;
    browser.removeEventListener("blur", check);
    page.removeEventListener("visibilitychange", check);
  };
  const check = () => {
    if (active && !canShowSecret(page)) {
      stop();
      hide();
    }
    return active;
  };
  browser.addEventListener("blur", check);
  page.addEventListener("visibilitychange", check);
  return { check, stop };
}
