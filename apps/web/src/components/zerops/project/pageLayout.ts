/**
 * A project's own page, in the page frame's column (`Page width="page"`): its header, then what
 * changes day to day and, under it, what is set up once, each section on the frame's rhythm: a
 * label hugs its card (`PAGE_GROUP`, the 8 px a `Section` keeps; a top section 12 px, `PAGE_SECTION`), sections stand 48 px apart.
 */
export const PAGE = "grid min-w-0 gap-12";
export const PAGE_COLS = "grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-12";
export const PAGE_MAIN = "grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-12";
export const PAGE_SIDE = "grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-12";

/** One section: its label hugging its card. */
export const PAGE_GROUP = "grid min-w-0 gap-2";

/** One of the page's top sections under its lead title: the same 12 px under every title. */
export const PAGE_SECTION = "grid min-w-0 gap-3";
