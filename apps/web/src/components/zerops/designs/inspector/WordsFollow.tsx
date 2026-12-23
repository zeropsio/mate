/**
 * A text's words following a word variable, from the Type section itself: the same diamond a
 * colour's field has picks the variable, and a row says which it follows, with the press that
 * lets it go. Followed, the words are the variable's in the theme shown (`data-words`, read by the
 * composed page); let go, the text has its own words again.
 */
import { WORDS_ATTRIBUTE } from "@t3tools/shared/design/compose";
import { aliasOf } from "@t3tools/shared/design/tokens";
import { partWords } from "@t3tools/shared/design/naming";
import { DiamondIcon, PencilIcon, UnlinkIcon } from "lucide-react";
import { useContext, useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { MenuTrigger } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";

import { DesignSessionContext, type DesignSessionStore } from "../designSession";
import { valueChange } from "../system/variables.logic";
import { attributeEdit, sharedOf, tokenLabel } from "./inspector.logic";
import { followedWords, wordsValue } from "./wordsFollow.logic";
import { IconPress, InspectorRow, VariableMenu, type InspectorHands } from "./InspectorParts";

/** The variable the selected texts' words follow; null when they follow none, or not the same one. */
const followedBy = (hands: InspectorHands): string | null =>
  sharedOf(hands.elements, (element) => {
    const said = element.node.attributes.get(WORDS_ATTRIBUTE);
    return said === undefined ? null : aliasOf(said);
  });

const follow = (hands: InspectorHands, name: string | null) =>
  hands.edit(attributeEdit(hands.elements, WORDS_ATTRIBUTE, name === null ? null : `var(${name})`));

/** At the Type section's head: the words take a word variable. Nothing where the design has none. */
export function WordsFollowPress({ hands }: { readonly hands: InspectorHands }) {
  const words = hands.tokens.filter((token) => token.kind === "word");
  if (words.length === 0 || !hands.mayEdit || followedBy(hands) !== null) return null;
  return (
    <VariableMenu
      onPick={(token) => follow(hands, token.name)}
      tokens={words}
      trigger={
        <MenuTrigger
          render={<Button aria-label="Words follow a variable" size="icon-xs" variant="ghost" />}
        >
          <DiamondIcon />
        </MenuTrigger>
      }
    />
  );
}

/**
 * The Type section's first row while the words follow a variable: which, and the press that lets
 * it go. On a canvas the words themselves are changed here too: a double press on the text (it is
 * what a person means by it), or the pencil, turns the row into the variable's words in the theme
 * they come from, which the row names, since changing them changes every text that follows it.
 */
export function WordsFollowRow({ hands }: { readonly hands: InspectorHands }) {
  const session = useContext(DesignSessionContext);
  const followed = followedBy(hands);
  if (followed === null) return null;
  if (session !== null && hands.mayEdit) {
    return <WordsFollowEdit hands={hands} name={followed} session={session} />;
  }
  return (
    <InspectorRow label="Words">
      <Text className="min-w-0 flex-1" truncate variant="meta">
        Follow {tokenLabel(followed)}
      </Text>
      <IconPress
        disabled={!hands.mayEdit}
        icon={<UnlinkIcon />}
        name="Detach the variable"
        onPress={() => follow(hands, null)}
      />
    </InspectorRow>
  );
}

function WordsFollowEdit({
  hands,
  name,
  session,
}: {
  readonly hands: InspectorHands;
  readonly name: string;
  readonly session: DesignSessionStore;
}) {
  const chosen = useStore(
    session,
    useShallow((s) => ({ theme: s.screenTheme, ...s.screenAxes })),
  );
  const [editing, setEditing] = useState(false);
  const row = useRef<HTMLSpanElement>(null);
  /** Escape leaves the words as they were. */
  const left = useRef(false);
  const node = hands.elements[0]?.node;
  const now = node === undefined ? null : followedWords(node, hands.tokens, chosen);
  // A double press on the canvas while a followed text is selected opens its words here.
  useEffect(() => {
    const stage = row.current?.closest<HTMLElement>("[role=application]");
    if (!stage) return;
    const onDouble = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.("[data-canvas-chrome]")) return;
      setEditing(true);
    };
    stage.addEventListener("dblclick", onDouble);
    return () => stage.removeEventListener("dblclick", onDouble);
  }, []);
  const where = now?.theme == null ? "every theme" : `the ${partWords(now.theme)} theme`;
  return (
    <>
      <InspectorRow label="Words">
        <span className="flex min-w-0 flex-1 items-center gap-0.5" ref={row}>
          {editing && now?.words != null ? (
            <Input
              aria-label={`${tokenLabel(name)} in ${where}`}
              autoFocus
              defaultValue={now.words}
              onBlur={(event) => {
                setEditing(false);
                const next = event.currentTarget.value;
                if (left.current || next === now.words) return;
                session.getState().changeDesign({
                  files: [valueChange(name, now.theme, wordsValue(next))],
                });
              }}
              onFocus={(event) => {
                left.current = false;
                event.currentTarget.select();
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Escape") left.current = true;
                if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
              }}
              size="field"
            />
          ) : (
            <>
              <Text className="min-w-0 flex-1" truncate variant="meta">
                Follow {tokenLabel(name)}
              </Text>
              {now?.words == null ? null : (
                <IconPress
                  icon={<PencilIcon />}
                  name="Change the variable's words"
                  onPress={() => setEditing(true)}
                />
              )}
              <IconPress
                icon={<UnlinkIcon />}
                name="Detach the variable"
                onPress={() => follow(hands, null)}
              />
            </>
          )}
        </span>
      </InspectorRow>
      {editing ? (
        <Text variant="meta">{`Changes ${tokenLabel(name)} in ${where}, for every text that follows it.`}</Text>
      ) : null}
    </>
  );
}
