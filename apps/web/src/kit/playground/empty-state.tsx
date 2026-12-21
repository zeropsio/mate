import { BoxIcon } from "lucide-react";

import { Button, InlineButton } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";

const SIZES = ["line", "row", "list", "section", "page"] as const;
// A row's mark is its own icon at the row's size; a list's, a section's and a page's grow with the room.
const MARK = {
  // A line draws no mark.
  line: { mark: null, code: "" },
  row: { mark: <BoxIcon />, code: "<BoxIcon />" },
  list: {
    mark: <BoxIcon className="size-6 text-muted-foreground" />,
    code: '<BoxIcon className="size-6 text-muted-foreground" />',
  },
  section: {
    mark: <BoxIcon className="size-8 text-muted-foreground" />,
    code: '<BoxIcon className="size-8 text-muted-foreground" />',
  },
  page: {
    mark: <BoxIcon className="size-10 text-muted-foreground" />,
    code: '<BoxIcon className="size-10 text-muted-foreground" />',
  },
} as const;

/** The title shown: none where it is empty, except a list's, which always names itself. */
const titleOf = (size: (typeof SIZES)[number], title: string) =>
  title === "" ? (size === "list" ? "No services yet" : undefined) : title;

export default definePlayground({
  section: "empty",
  name: "EmptyState",
  imports: 'import { EmptyState } from "~/components/ui/empty";',
  controls: {
    size: {
      kind: "enum",
      options: SIZES,
      note: "a quiet sentence, where a list's rows would be, a list among others, a panel, a page",
    },
    mark: { kind: "boolean", note: "the place's own icon or the subject's face" },
    title: {
      kind: "text",
      note: "a list's, a section's or a page's name over its line; a list always has one",
    },
    action: { kind: "boolean", note: "the one way to fill it; none when there is nothing to do" },
    children: { kind: "text", note: "what will be here, true for this viewer" },
  },
  initial: {
    size: "section",
    mark: true,
    title: "",
    action: true,
    children: "No services yet. Add one and its Mate deploys it here.",
  },
  render: ({ size, mark, title, action, children }) => (
    // The room each size stands in: a list, a panel, a page at a size the stage holds whole.
    <div
      className={
        size === "page"
          ? "relative flex h-96 w-160 min-w-0 flex-col overflow-hidden rounded-card border"
          : size === "section"
            ? "relative flex min-h-40 w-110 min-w-0 flex-col overflow-hidden rounded-card border"
            : size === "row" || size === "list"
              ? "relative flex min-h-12 w-110 min-w-0 flex-col overflow-hidden rounded-card border"
              : "w-110 min-w-0 rounded-card border p-4"
      }
    >
      <EmptyState
        action={
          !action ? undefined : size === "line" ? (
            <InlineButton>Add a service</InlineButton>
          ) : (
            <Button size="sm" variant="secondary">
              Add a service
            </Button>
          )
        }
        mark={mark && size !== "line" ? MARK[size].mark : undefined}
        size={size}
        title={titleOf(size, title)}
      >
        {children}
      </EmptyState>
    </div>
  ),
  jsx: ({ size, mark, title, action, children }) =>
    jsxElement(
      "EmptyState",
      {
        size,
        mark: mark && size !== "line" ? jsxCode(MARK[size].code) : undefined,
        title: titleOf(size, title),
        action: !action
          ? undefined
          : size === "line"
            ? jsxCode("<InlineButton>Add a service</InlineButton>")
            : jsxCode('<Button size="sm" variant="secondary">Add a service</Button>'),
      },
      children,
      { size: "section" },
    ),
  usage: {
    do: [
      "Show it only once the source answered that there is nothing; before that it is Loading.",
      "Say what will be here in one line, true for the person reading it.",
      "Offer at most one action, and none when the viewer can do nothing about it.",
      "Give a section or a page a title when the place needs naming before its line: a panel that is all this state.",
    ],
    dont: [
      "Show it after a refusal or an error: that is a Failure.",
      "Build a bespoke one from Empty's parts when one of its five sizes fits.",
      "Draw a muted line by hand where nothing is: the line size is it, beside Loading's words and Failure's line.",
      "Explain how the system works; say what the person sees here next.",
    ],
  },
});
