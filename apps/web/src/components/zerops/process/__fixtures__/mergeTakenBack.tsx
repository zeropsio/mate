import { type ReactNode, useEffect, useState } from "react";

import { noticeDoor } from "~/lib/notices";

import { ChangeCard, type ChangeCardProps } from "../ChangeCard";

type Moment = "ready" | "held" | "goes" | "merged";

/** What follows by itself: HQ holds a plain Merge 5 s, then merges it in 1 s. */
const FOLLOWS: Partial<Record<Moment, { readonly next: Moment; readonly afterMs: number }>> = {
  held: { next: "goes", afterMs: 5_000 },
  goes: { next: "merged", afterMs: 1_000 },
};

/** The proposed Merge at its own pace: press it, then Undo or wait. */
export function MergeTakenBack({
  cards,
}: {
  readonly cards: Readonly<Record<Moment, ChangeCardProps>>;
}) {
  const [at, setAt] = useState<Moment>("ready");
  useEffect(() => {
    const follows = FOLLOWS[at];
    if (follows === undefined) return undefined;
    const timer = window.setTimeout(() => setAt(follows.next), follows.afterMs);
    return () => window.clearTimeout(timer);
  }, [at]);
  return (
    <ChangeCard
      {...cards[at]}
      onPress={({ act }) => {
        if (act === "merge") setAt("held");
        if (act === "undo-merge") setAt("ready");
      }}
    />
  );
}

const TITLE = "Simple weather dashboard";

/** Undo pressed on the notice. */
const takenBack = () =>
  noticeDoor.add(
    noticeDoor.stacked({ type: "success", title: "#2 was not merged", description: TITLE }),
  );

/** While HQ holds the merge: it goes when HQ begins, so it has no time of its own. */
function merging(): string {
  const id = noticeDoor.add(
    noticeDoor.stacked({
      type: "loading",
      title: "Merging #2…",
      description: TITLE,
      timeout: 0,
      actionProps: {
        children: "Undo",
        onClick: () => {
          noticeDoor.close(id);
          takenBack();
        },
      },
    }),
  );
  return id;
}

/** What another screen says of the reader's Merge, over what it shows. */
export function MergeNotice({
  notice,
  children,
}: {
  readonly notice: "merging" | "taken-back" | undefined;
  readonly children: ReactNode;
}) {
  useEffect(() => {
    if (notice === undefined) return undefined;
    const id = notice === "merging" ? merging() : takenBack();
    return () => noticeDoor.close(id);
  }, [notice]);
  return children;
}
