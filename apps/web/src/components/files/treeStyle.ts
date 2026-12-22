/**
 * How a pierre file tree sits on the app's surfaces: on the page's background, which every tree
 * stands on, with a translucent selected row. The tree's background is also what pierre paints
 * behind the "…" of a shortened name, so it is never transparent: a see-through marker left the
 * clipped letters showing through it ("CHANGELOGmd"). The selected row mixes the tree's own text
 * colour, resolved once, so a selected row and the "…" on it get one colour. pierre shortens a
 * name with no extension by splitting it at its middle into two pieces, each its own block; a space
 * that starts the second piece is kept, or it collapsed and "0 — AI Agent" read "0 — AIAgent".
 */
export const TREE_UNSAFE_CSS = `
  :host {
    --trees-bg-override: var(--files-tree-ground, var(--background));
    --trees-selected-bg-override: color-mix(in srgb, var(--trees-fg) 12%, transparent);
    --trees-border-color-override: color-mix(in srgb, currentColor 14%, transparent);
    --trees-font-family-override: var(--font-sans);
    --trees-font-size-override: 12px;
  }
  button[data-type='item'] { border-radius: 5px; }
  /* A file not committed wears a dot, as a folder that holds one does: git's status of a checkout
     says that it changed, not how. */
  [data-item-git-status] > [data-item-section='git'] > span { font-size: 0; }
  [data-item-git-status] > [data-item-section='git'] > span::before {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
    content: "";
  }
  [data-truncate-content] { white-space-collapse: preserve; }
`;
