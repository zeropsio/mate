import { plainAddresses } from "@t3tools/shared/proseWord";
import type { ReactNode } from "react";
import { InlineButton } from "../ui/button";

/** A reason as it was told, each address in it (where to pay, what to renew, where a key is made) a link. */
export function ReasonWords({ words }: { readonly words: string }) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const { start, end, href } of plainAddresses(words)) {
    parts.push(
      words.slice(cursor, start),
      <InlineButton
        // Above the press that covers its row; a long address wraps with the sentence.
        className="pointer-events-auto relative z-1 inline font-normal whitespace-normal wrap-anywhere"
        key={start}
        render={<a href={href} rel="noopener noreferrer" target="_blank" />}
      >
        {words.slice(start, end)}
      </InlineButton>,
    );
    cursor = end;
  }
  return (
    <>
      {parts}
      {words.slice(cursor)}
    </>
  );
}
