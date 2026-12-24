/**
 * What Ask offers about the phone page of the screen in hand, read off the session, and the press
 * that writes the ask for the person to read and send, as the same offer under a reply does: one
 * that went off at the press surprised the person who had read the other. `fresh` while the person changed that screen by hand since its phone page was last
 * asked to follow: the head of the properties then carries the offer.
 */
import { deviceOfPage } from "@t3tools/shared/design/format";
import { useState } from "react";

import { phoneFollowsAsk, phoneTooAsk, type PreparedAsk } from "../asks";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { sessionPages } from "../sessionPages";
import { ownChangeOf, phonePageOf, phonePageWords } from "./phonePage.logic";

export interface PhonePageAsk {
  readonly words: string;
  /** The same in two words, where room is tight. */
  readonly short: string;
  readonly fresh: boolean;
  readonly ask: () => void;
}

export function usePhonePage(onAsk: ((ask: PreparedAsk) => void) | undefined): PhonePageAsk | null {
  const store = useDesignSessionStore();
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const screen = useDesignSession((s) =>
    s.selection.kind === "nodes"
      ? s.selection.screen
      : s.selection.kind === "screens" && s.selection.screens.length === 1
        ? (s.selection.screens[0] ?? null)
        : null,
  );
  const part = useDesignSession((s) => s.selection.kind === "nodes");
  const width = useDesignSession((s) =>
    screen === null ? null : (s.tree(screen)?.head.width ?? null),
  );
  const screens = useDesignSession((s) => s.screens);
  const changed = useDesignSession((s) => (screen === null ? null : ownChangeOf(s.undo, screen)));
  // The change each screen's phone page was last asked to follow.
  const [asked, setAsked] = useState<ReadonlyMap<string, number>>(new Map());
  if (!onAsk || !mayEdit) return null;
  const pages = sessionPages(store.getState());
  const page = phonePageOf({ screen, part, width, screens, pages });
  if (page === null) return null;
  return {
    ...phonePageWords(page, pages),
    fresh: page.kind === "follow" && changed !== null && changed > (asked.get(page.screen) ?? -1),
    ask: () => {
      const state = store.getState();
      if (page.kind === "draw") {
        onAsk(phoneTooAsk({ screens: 1 }));
        return;
      }
      if (changed !== null) setAsked(new Map(asked).set(page.screen, changed));
      onAsk(
        phoneFollowsAsk({
          title: state.screenName(page.screen),
          file: page.screen,
          pages: page.pages,
          tablet: page.pages.length === 1 && deviceOfPage(page.pages[0]!, pages) === "tablet",
          part,
        }),
      );
    },
  };
}
