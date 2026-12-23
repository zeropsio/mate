/**
 * An application's public links, read while a screen shows them (`appLinks`), and the presses on
 * them: a page's link in its conversation (`usePageLink`).
 */
import { useAtomValue } from "@effect/atom-react";
import { appLinks, type AppLinksRead } from "@t3tools/client-runtime/data";
import {
  pageLinkMade,
  pageLinkUpload,
  type PageTheme,
} from "@t3tools/client-runtime/zerops/publishedPage";
import type { CallResultPage, EnvironmentId, ThreadId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import { pageLinkView, type PageLinkView } from "./appLinks.logic";
import { useMateAppId } from "./useTaskSession";
import { useAccountOrgId, useAccountStoreForAdapters } from "./accountData";

export type { PageLinkView } from "./appLinks.logic";

const UNREAD = Atom.make<AppLinksRead>({
  links: { state: "unread" },
  writes: undefined,
  actions: {},
});

/** A link a press acts on: its id, and what its presses are recorded under (`linkSubject`). */
interface LinkPressed {
  readonly id: string;
  readonly subject: string;
}

/** The application's links as read, read while `shown`, and the account's host for its presses. */
function useLinks(appId: string | null, shown: boolean) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("artifacts");
  // Nothing of them is drawn while not shown: a conversation's many pages hold no read of them.
  const key = useMemo(
    () => (!shown || orgId === null || appId === null ? null : { orgId, appId }),
    [shown, orgId, appId],
  );
  const read = useAtomValue(
    store === null || key === null ? UNREAD : store.data.project(appLinks, key),
  );
  useEffect(() => {
    if (host !== null && key !== null) return host.demand(key);
  }, [host, key]);
  const ready = host !== null && key !== null ? { host, key } : null;
  return {
    read,
    ready,
    again: () => {
      ready?.host.again(ready.key);
    },
    withdraw: (link: LinkPressed) => {
      if (ready !== null) void ready.host.withdraw(ready.key, link.subject, link.id);
    },
  };
}

/** A page's link as its popover shows it, and the popover's presses. */
export interface PageLinkPresses {
  readonly view: PageLinkView;
  readonly make: () => void;
  readonly update: () => void;
  readonly turnOff: () => void;
  readonly again: () => void;
}

/**
 * A page's link, as its popover shows it (`pageLinkView`), read while the popover is `open`, and
 * its presses: Make a link and Update put the page as `html` and `theme` hold it now.
 */
export function usePageLink(input: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly page: CallResultPage;
  /** The page's HTML; `null` while it is read: nothing is sent. */
  readonly html: string | null;
  readonly theme: PageTheme;
  readonly open: boolean;
}): PageLinkPresses & {
  /** Whether the page has an application to hold its link: without one, there is no press. */
  readonly offered: boolean;
} {
  const { threadId, page, html, theme, open } = input;
  const appId = useMateAppId(input.environmentId);
  const links = useLinks(appId, open);
  const made = useMemo(
    () => pageLinkMade(threadId, { title: page.title, asset: page.asset }),
    [threadId, page.title, page.asset],
  );
  const view = pageLinkView(links.read, made);
  const { ready } = links;
  const upload = () => (html === null ? null : pageLinkUpload(made, html, theme));
  return {
    offered: appId !== null,
    view,
    make: () => {
      const files = upload();
      if (ready !== null && files !== null) void ready.host.publish(ready.key, made.source, files);
    },
    update: () => {
      const files = upload();
      if (ready !== null && files !== null && view.kind === "made")
        void ready.host.update(ready.key, made.source, view.id, files);
    },
    turnOff: () => {
      if (view.kind === "made") links.withdraw({ id: view.id, subject: made.source });
    },
    again: links.again,
  };
}
