/**
 * How a pierre file tree sits on the app's surfaces: on the page's background, which every tree
 * stands on, with translucent row states. The tree's background is also what pierre paints behind
 * the "…" of a shortened name, so it is never transparent: a see-through marker left the clipped
 * letters showing through it ("CHANGELOGmd").
 */
export const TREE_UNSAFE_CSS = `
  :host {
    --trees-bg-override: var(--background);
    --trees-selected-bg-override: color-mix(in srgb, currentColor 12%, transparent);
    --trees-hover-bg-override: color-mix(in srgb, currentColor 7%, transparent);
    --trees-border-color-override: color-mix(in srgb, currentColor 14%, transparent);
    --trees-font-family-override: var(--font-sans);
    --trees-font-size-override: 12px;
  }
  button[data-type='item'] { border-radius: 5px; }
`;
