/** What a person points at on a canvas, as a message to a Mate carries it. */
export interface PointedDesign {
  /** `app/design/checkout`. */
  readonly design: string;
  /** Screens or elements, in the order they were selected; none: the whole design. */
  readonly at: ReadonlyArray<
    | { readonly kind: "screen"; readonly file: string; readonly title: string }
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
