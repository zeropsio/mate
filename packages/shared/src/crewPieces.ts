/**
 * What a person counts as a crew's pieces: pieces of work. A review piece (one that `reviews`
 * another) lands nothing and is never counted, on the Board, the run card or a piece's sheet.
 *
 * Pure.
 */

/** A piece of work the person counts; never a review of one. */
export const crewCountsAsPiece = (task: { readonly reviews?: string | undefined }): boolean =>
  task.reviews === undefined;
