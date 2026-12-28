/**
 * The interface size this device has while the person chose none, in pixels, as the stylesheet
 * gives it (`--font-size-interface`, `styles/document.css`): a phone's is larger.
 */
export function deviceFontSize(): number {
  const styled = getComputedStyle(document.documentElement).getPropertyValue(
    "--font-size-interface",
  );
  return Number.parseFloat(styled) || 16;
}
