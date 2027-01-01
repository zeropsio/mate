/** The cards and menus of the page that stand open or are just closing: some of the app's stay in the page closed. */
export const openCards = (): ReadonlyArray<Element> => [
  ...document.querySelectorAll(
    ':is([data-slot="popover-popup"],[data-slot="menu-popup"],[data-slot="select-popup"]):is([data-open],[data-ending-style])',
  ),
];
