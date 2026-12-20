/**
 * Where a dialog stands by default: a fixed distance from the top, so content that grows or
 * changes moves only its bottom edge — the top, the title and what the person was reading hold.
 * A dialog sized to what it asks stands centred instead (`DialogPopup`'s `placement="center"`).
 */
const DIALOG_VIEWPORT_CLASS =
  "fixed inset-0 z-50 grid grid-rows-[minmax(1rem,12vh)_auto_1fr] justify-items-center p-4";

const DIALOG_BACKDROP_CLASS =
  "dialog-backdrop fixed inset-0 z-50 transition-all duration-260 ease-in-out-strong data-ending-style:opacity-0 data-starting-style:opacity-0";

/** The same tint without the blur: behind a dialog that follows work the app goes on with. */
const DIALOG_BACKDROP_PLAIN_CLASS =
  "dialog-backdrop-plain fixed inset-0 z-50 transition-all duration-260 ease-in-out-strong data-ending-style:opacity-0 data-starting-style:opacity-0";

/** Near black in both themes: behind a picture or a video shown as large as the window lets it be. */
const DIALOG_BACKDROP_MEDIA_CLASS =
  "dialog-media-backdrop fixed inset-0 z-50 transition-opacity duration-260 ease-in-out-strong data-ending-style:opacity-0 data-starting-style:opacity-0";

/**
 * The popup sets the kit's body type (14 px), as a row does: text and an `InlineButton` that stand
 * on their own in a dialog (a fold's trigger, a link under the facts) keep the size around them
 * rather than the browser's 16 px (Karel 12-20: links oversized in several places).
 */
const DIALOG_POPUP_CLASS =
  "dialog-surface text-body -translate-y-[calc(1.25rem*var(--nested-dialogs))] relative flex min-h-0 w-full min-w-0 scale-[calc(1-0.1*var(--nested-dialogs))] flex-col rounded-sheet border opacity-[calc(1-0.1*var(--nested-dialogs))] outline-none transition-[scale,opacity,translate] duration-260 ease-in-out-strong will-change-transform data-nested:data-ending-style:translate-y-8 data-nested:data-starting-style:translate-y-8 data-nested-dialog-open:origin-top data-ending-style:scale-98 data-starting-style:scale-98 data-ending-style:opacity-0 data-starting-style:opacity-0 [-webkit-app-region:no-drag]";

/**
 * Its close button. Over a header, its middle stands on the title's line and its icon on the
 * content's right edge: the header's 24 px padding, a 20 px title, a 32 px button round a 16 px
 * icon. A dialog without a header keeps it tucked in the corner.
 */
const DIALOG_CLOSE_CLASS =
  "absolute end-2 top-2 [[data-slot$=dialog-popup]:has(>[data-slot$=dialog-header])>&]:end-4 [[data-slot$=dialog-popup]:has(>[data-slot$=dialog-header])>&]:top-4.5";

/**
 * Below 640 px a dialog is a sheet at the screen's foot. A sheet with no footer keeps its last line
 * clear of the home indicator itself; one with a footer leaves that to the footer, whose ground
 * runs to the screen's edge (`DIALOG_MOBILE_FOOTER_CLASS`).
 */
const DIALOG_MOBILE_SHEET_CLASS =
  "max-sm:max-w-none max-sm:rounded-none max-sm:border-x-0 max-sm:border-t max-sm:border-b-0 max-sm:opacity-[calc(1-min(var(--nested-dialogs),1))] max-sm:data-ending-style:translate-y-4 max-sm:data-starting-style:translate-y-4 max-sm:not-has-[[data-slot$=dialog-footer]]:pb-safe";

/**
 * A sheet's footer on a phone: its buttons stack as wide as the sheet, each 40 px tall so two
 * neighbours never share a finger's 44 px, and the last one stands clear of the home indicator.
 */
const DIALOG_MOBILE_FOOTER_CLASS =
  "max-sm:pb-[max(--spacing(4),env(safe-area-inset-bottom))] max-sm:[&>:is(button,a)]:min-h-10";

export {
  DIALOG_BACKDROP_CLASS,
  DIALOG_BACKDROP_MEDIA_CLASS,
  DIALOG_BACKDROP_PLAIN_CLASS,
  DIALOG_CLOSE_CLASS,
  DIALOG_MOBILE_FOOTER_CLASS,
  DIALOG_MOBILE_SHEET_CLASS,
  DIALOG_POPUP_CLASS,
  DIALOG_VIEWPORT_CLASS,
};
