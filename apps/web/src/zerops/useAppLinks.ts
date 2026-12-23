/**
 * An application's public links, read while a screen shows them, and the presses on them: a page's
 * link in its conversation (`usePageLink`), the project's Links page (`useLinksPage`) and its row on
 * the project's page (`useLinksCount`) share one read (`appLinks`).
 */
import { useAtomValue } from "@effect/atom-react";
import { appLinks, type AppLinksRead } from "@t3tools/client-runtime/data";
import {
  designLinkMade,
  pageLinkMade,
  pageLinkUpload,
  pageLinkVersion,
  type PageTheme,
} from "@t3tools/client-runtime/zerops/publishedPage";
import type { CallResultPage, EnvironmentId } from "@t3tools/contracts";
import { couldntRead } from "@t3tools/client-runtime/zerops/hq";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import {
  linksCountWords,
  linksPageView,
  pageLinkView,
  type LinkMakers,
  type LinksPageView,
  type PageLinkView,
} from "./appLinks.logic";
import { useMateFaces } from "./useBoardTasks";
import { useMateAppId, useMateProjectId } from "./useTaskSession";
import { useHqPersonNames } from "./useZeropsMateOwners";
import { useAccountOrgId, useAccountStoreForAdapters } from "./accountData";

export type { LinkMaker, LinkRowView, LinksPageView, PageLinkView } from "./appLinks.logic";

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
    extend: (link: LinkPressed) => {
      if (ready !== null) void ready.host.extend(ready.key, link.subject, link.id);
    },
    withdraw: (link: LinkPressed) => {
      if (ready !== null) void ready.host.withdraw(ready.key, link.subject, link.id);
    },
  };
}

/** The version of the page `html` is (`pageLinkVersion`), worked out while `shown`; `null` until then. */
function usePageVersion(html: string | null, shown: boolean): string | null {
  const [read, setRead] = useState<{ readonly html: string; readonly version: string } | null>(
    null,
  );
  useEffect(() => {
    if (!shown || html === null) return;
    let live = true;
    void pageLinkVersion(html).then((version) => {
      if (live) setRead({ html, version });
    });
    return () => {
      live = false;
    };
  }, [html, shown]);
  return read !== null && read.html === html ? read.version : null;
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
 * its presses: Create a public link and Update put the page as `html` and `theme` hold it now.
 */
export function usePageLink(input: {
  readonly environmentId: EnvironmentId;
  readonly page: CallResultPage;
  /** The page's HTML; `null` while it is read: nothing is sent. */
  readonly html: string | null;
  readonly theme: PageTheme;
  readonly open: boolean;
}): PageLinkPresses & {
  /** Whether the page has an application to hold its link: without one, there is no press. */
  readonly offered: boolean;
} {
  const { page, html, theme, open } = input;
  const appId = useMateAppId(input.environmentId);
  const links = useLinks(appId, open);
  const mate = useMateProjectId(input.environmentId);
  const version = usePageVersion(html, open);
  const made = useMemo(
    () => (mate === undefined || version === null ? null : pageLinkMade(mate, page.title, version)),
    [mate, page.title, version],
  );
  const view: PageLinkView = made === null ? { kind: "reading" } : pageLinkView(links.read, made);
  const { ready } = links;
  return {
    offered: appId !== null,
    view,
    make: () => {
      if (ready !== null && made !== null && html !== null)
        void ready.host.publish(ready.key, made.source, pageLinkUpload(made, html, theme));
    },
    update: () => {
      if (ready !== null && made !== null && html !== null && view.kind === "made")
        void ready.host.update(ready.key, made.source, view.id, pageLinkUpload(made, html, theme));
    },
    turnOff: () => {
      if (made !== null && view.kind === "made")
        links.withdraw({ id: view.id, subject: made.source });
    },
    again: links.again,
  };
}

/** What a design's link is read and made from (`useDesignLink`). */
export interface DesignLinkInput {
  /** The Mate whose application holds the link. */
  readonly environmentId: EnvironmentId;
  readonly design: { readonly path: string; readonly name: string; readonly version: string };
  readonly build: () => Promise<ReadonlyMap<string, Uint8Array> | null>;
  readonly open: boolean;
}

/**
 * A design's link, as its popover shows it (`pageLinkView`, by `designLinkMade`), read while the
 * popover is `open`, and its presses: Create a public link and Update put there the files `build`
 * makes of the design as it stands then; a `build` that answers null sends nothing. While it makes
 * them, the press's spinner turns as while it is sent.
 */
export function useDesignLink(
  input: DesignLinkInput,
): PageLinkPresses & { readonly offered: boolean } {
  const { design, build, open } = input;
  const appId = useMateAppId(input.environmentId);
  const links = useLinks(appId, open);
  const made = designLinkMade(design);
  const read = pageLinkView(links.read, made);
  const [making, setMaking] = useState<"publish" | "update" | null>(null);
  const view =
    making !== null && (read.kind === "none" || read.kind === "made")
      ? { ...read, busy: making }
      : read;
  const { ready } = links;
  const send = async (verb: "publish" | "update") => {
    if (ready === null || making !== null) return;
    setMaking(verb);
    try {
      const files = await build();
      if (files === null) return;
      const upload = {
        title: made.title,
        source: made.source,
        version: made.version,
        files: [...files].map(([path, bytes]) => ({ path, bytes: new Blob([bytes.slice()]) })),
      };
      if (verb === "publish") void ready.host.publish(ready.key, made.source, upload);
      else if (read.kind === "made")
        void ready.host.update(ready.key, made.source, read.id, upload);
    } finally {
      setMaking(null);
    }
  };
  return {
    offered: appId !== null,
    view,
    make: () => void send("publish"),
    update: () => void send("update"),
    turnOff: () => {
      if (read.kind === "made") links.withdraw({ id: read.id, subject: made.source });
    },
    again: links.again,
  };
}

/** Every link of the project, as its Links page lists them (`linksPageView`), and their presses. */
export function useLinksPage(appId: string): {
  readonly view: LinksPageView;
  readonly extend: (link: LinkPressed) => void;
  readonly turnOff: (link: LinkPressed) => void;
  readonly again: () => void;
} {
  const links = useLinks(appId, true);
  const faces = useMateFaces();
  const people = useHqPersonNames(useAccountOrgId() ?? undefined);
  const makers = useMemo(
    (): LinkMakers => ({
      mate: (projectId) => faces.get(projectId),
      person: (userId) => {
        const name = people(userId);
        return name === undefined ? undefined : { name, picture: people.picture(userId) ?? null };
      },
    }),
    [faces, people],
  );
  return {
    view: linksPageView(links.read, makers),
    extend: links.extend,
    turnOff: links.withdraw,
    again: links.again,
  };
}

/**
 * The project page's Links row: how many pages have a link, or that the links could not be read;
 * `null` while they are read. `open`: there is a page to open them on.
 */
export function useLinksCount(appId: string): {
  readonly words: string | null;
  readonly open: boolean;
} {
  const { links } = useLinks(appId, true).read;
  if (links.state === "known")
    return { words: linksCountWords(links.links.length), open: links.links.length > 0 };
  if (links.state === "failed" || links.state === "withheld")
    return { words: couldntRead("the project's links"), open: true };
  return { words: null, open: false };
}
