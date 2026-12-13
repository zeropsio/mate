import type { NamingWords } from "@t3tools/client-runtime/zerops/phaseWords";
import { Fragment } from "react";

import { Text } from "~/components/ui/text";

/** Each part keyed by where it starts in the sentence: the same name said twice is two parts. */
function keyedWords(words: NamingWords) {
  const keyed: Array<{ readonly key: string; readonly word: NamingWords[number] }> = [];
  let at = 0;
  for (const word of words) {
    const text = typeof word === "string" ? word : word.code;
    keyed.push({ key: `${String(at)}:${text}`, word });
    at += text.length;
  }
  return keyed;
}

/** Words drawn, the names in them (a version, a vault key) in code type. */
export function WordsOf({ words }: { readonly words: NamingWords }) {
  return (
    <>
      {keyedWords(words).map(({ key, word }) =>
        typeof word === "string" ? (
          <Fragment key={key}>{word}</Fragment>
        ) : (
          <Text variant="code" key={key}>
            {word.code}
          </Text>
        ),
      )}
    </>
  );
}
