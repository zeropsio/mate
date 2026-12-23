/** What a person points at on a canvas, as a message to a Mate carries it. */
export interface PointedDesign {
  /** `app/design/checkout`. */
  readonly design: string;
  /** A note sent from the canvas: it stands first, and `at` is what it is pinned to. */
  readonly note?: { readonly id: string; readonly by: string; readonly text: string };
  /**
   * How the Mate should do it, behind the chip (the person's own words stand in the box): a
   * prepared ask's machine half.
   */
  readonly forMate?: string;
  /** Its design.json name, where the whole design is pointed at; its folder's when none. */
  readonly name?: string;
  /** No screen of it is drawn yet: the person asks for a new design in this folder. */
  readonly fresh?: true;
  /** Screens, elements or a component, in the order they were selected; none: the whole design. */
  readonly at: ReadonlyArray<
    | { readonly kind: "screen"; readonly file: string; readonly title: string }
    /** A component (`parts/button.html`), by its name; `title` says it as the canvas names it. */
    | { readonly kind: "component"; readonly file: string; readonly title: string }
    | {
        readonly kind: "element";
        readonly file: string;
        readonly title: string;
        readonly label: string;
        readonly lines: readonly [first: number, last: number];
        /** Its own source, cut to its first lines when long. */
        readonly source: string;
      }
  >;
}
