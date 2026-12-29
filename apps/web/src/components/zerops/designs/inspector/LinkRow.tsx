/**
 * Where a text's words lead, in the panel's Type section: part of them chosen in the open field,
 * those (as ⌘K does); else all of them. One field for the address, read by the one rule of what a
 * link may be (`linkAddress`): Enter puts it on, Escape leaves it as it was, what it refuses is said
 * under the row and what was written stays; Remove where a link stands. Mixed where they differ.
 */
import { Link2Icon, XIcon } from "lucide-react";
import { useState } from "react";

import { runsOf } from "@t3tools/shared/design/edit";
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import { linkAddress } from "@t3tools/shared/design/io/play";
import { readScreen } from "@t3tools/shared/design/tree";
import { looksIn, markWords } from "@t3tools/shared/design/wordMarks";

import { FieldBar, FieldBarInput, FieldBarPress } from "~/components/ui/field-bar";
import { Text } from "~/components/ui/text";

import { useDesignSession, type DesignSessionStore } from "../designSession";
import { lookOnChoice, type FieldChoice } from "../canvas/TextEditor";
import { InspectorRow } from "./InspectorParts";

interface LinkRowProps {
  readonly store: DesignSessionStore;
  readonly node: string;
  /** Part of its words chosen in the open field (or its caret); null: all of them. */
  readonly part: FieldChoice | null;
  readonly mayEdit: boolean;
}

/** Stands only on a canvas: it reads the page of what is chosen from the canvas's session. */
export function LinkRow(props: LinkRowProps) {
  const screen = useDesignSession((state) =>
    state.selection.kind === "nodes" ? state.selection.screen : null,
  );
  return screen === null ? null : <LinkField {...props} screen={screen} />;
}

function LinkField({
  store,
  screen,
  node,
  part,
  mayEdit,
}: LinkRowProps & { readonly screen: string }) {
  const session = store.getState();
  const text = session.files.get(screen)?.text;
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  const whole = (() => {
    if (text === undefined) return null;
    const tree = readScreen(text);
    if (!tree.nodes.has(node)) return null;
    const runs = runsOf(text, tree, node);
    const total = runs
      .map((run) => (typeof run === "string" ? run.length : "break" in run ? 1 : 0))
      .reduce((sum, one) => sum + one, 0);
    return { tree, runs, total };
  })();
  const looks = part?.looks ?? (whole && looksIn({ ...whole, from: 0, to: whole.total, theme }));
  const links = new Set((looks ?? []).map((look) => look.link ?? null));
  const href = links.size === 1 ? [...links][0]! : null;
  // The words lead to more than one place.
  const mixed = href === null && [...links].some((one) => one !== null);
  const pages = session.screens
    .filter((one) => designFileKind(one) === "screen")
    .map((file) => ({ file, name: session.screenName(file) }));
  const shown = pages.find((page) => page.file === href)?.name ?? href ?? "";
  const [written, setWritten] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const put = (address: string | null) => {
    if (part !== null) lookOnChoice(store, { property: "link", value: address }, {});
    else if (whole !== null && whole.total > 0) {
      const marked = markWords({
        ...whole,
        from: 0,
        to: whole.total,
        mark: { property: "link", value: address },
        base: {},
        theme,
      });
      if (marked !== null)
        session.changeDesign({
          screen: {
            file: screen,
            edits: [{ kind: "words", node, runs: marked.runs, made: marked.made }],
          },
        });
    }
    setWritten(null);
    setRefused(null);
  };
  return (
    <>
      <InspectorRow>
        <FieldBar>
          <FieldBarPress flush render={<span />}>
            <Link2Icon aria-hidden />
          </FieldBarPress>
          <FieldBarInput
            aria-label="Where the words lead"
            disabled={!mayEdit}
            onChange={(event) => {
              setWritten(event.target.value);
              setRefused(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setWritten(null);
                setRefused(null);
              }
              if (event.key !== "Enter" || written === null) return;
              event.preventDefault();
              const answer = linkAddress(written, pages);
              if ("refused" in answer) setRefused(answer.refused);
              else put(answer.href);
            }}
            placeholder={mixed ? "Mixed" : "Address, mail or page"}
            value={written ?? shown}
          />
          {href === null || !mayEdit ? null : (
            <FieldBarPress aria-label="Remove the link" onClick={() => put(null)}>
              <XIcon aria-hidden />
            </FieldBarPress>
          )}
        </FieldBar>
      </InspectorRow>
      {refused === null ? null : <Text variant="note">{refused}</Text>}
    </>
  );
}
