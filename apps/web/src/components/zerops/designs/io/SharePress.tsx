/**
 * Share: the design at a public link anyone who holds it opens without signing in, its screens to
 * click through as Export as a website makes them (`siteOf`), fitted to what a link takes
 * (`siteForLink`). Its popover is every link's (`PublicLinkPanel`): before the press it says what
 * anyone may do, how long the link lives and what will not come along (`linkLeaves`); then the
 * address with Copy, Update once the design moved on, and Turn off. What stands at the press is
 * published, whoever is drawing. A press of its own, with no layout: the canvas gives it its seat.
 */
import { designLinkVersion, linkLeaves, siteForLink } from "@t3tools/shared/design/io/linkSite";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import { LinkIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { PublicLinkPanel } from "~/components/zerops/PublicLinkPanel";
import { DESIGN_LINK_OPENS } from "~/zerops/appLinks.logic";
import { useDesignLink, type DesignLinkInput } from "~/zerops/useAppLinks";

import { Tip } from "../canvas/Tip";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { siteOf } from "./exportActs";

const SHARE = "Share";

export function SharePress({
  environmentId,
  mayMake,
}: {
  /** The Mate whose application holds the link. */
  readonly environmentId: DesignLinkInput["environmentId"];
  /**
   * The person may change this Mate's designs; one looking at another person's Mate sees the
   * link there is, and makes or changes none.
   */
  readonly mayMake: boolean;
}) {
  const store = useDesignSessionStore();
  const path = useDesignSession((s) => s.path);
  const name = useDesignSession((s) => s.manifest.name ?? "Design");
  const files = useDesignSession((s) => s.files);
  const assets = useDesignSession((s) => s.assets);
  const hasScreens = useDesignSession((s) => s.screens.length > 0);
  const [open, setOpen] = useState(false);
  // The design's state, as the link's version: a change of any file reads as changed since.
  const version = useMemo(
    () =>
      designLinkVersion([
        ...[...files.values()].map((each) => [each.file, each.revision] as const),
        ...[...assets].map(([file, asset]) => [file, asset.revision] as const),
      ]),
    [files, assets],
  );
  // Too large for a link, as the design stood at its press: a change of it may fit again.
  const [tooLarge, setTooLarge] = useState<{
    readonly version: string;
    readonly words: string;
  } | null>(null);
  const refused = tooLarge?.version === version ? tooLarge.words : null;
  const link = useDesignLink({
    environmentId,
    design: { path, name, version },
    open,
    build: async () => {
      setTooLarge(null);
      try {
        const site = await siteOf(store);
        if (site === null) return null;
        const fitted = siteForLink(site.files);
        if (fitted.over !== null) {
          setTooLarge({
            version,
            words:
              fitted.over === "files"
                ? `It is ${countWords(fitted.files.size, "file")}: a link holds 200 at most.`
                : `It is ${String(Math.ceil(bytesOf(fitted.files) / 1024 / 1024))} MB: a link holds 20 MB at most.`,
          });
          return null;
        }
        return fitted.files;
      } catch (error) {
        store.getState().say(failureWords(error, "The design could not be put at its link."));
        return null;
      }
    },
  });
  // What will not come along, read only while the popover is open: it reads every text.
  const leaves = useMemo(
    () => (open ? leavesWords(files, assets, refused) : null),
    [open, files, assets, refused],
  );
  const view =
    !mayMake && (link.view.kind === "none" || link.view.kind === "made")
      ? { ...link.view, may: false }
      : link.view;
  if (!link.offered) return null;
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <Tip label={SHARE} side="bottom">
        <PopoverTrigger
          render={<Button aria-label={SHARE} disabled={!hasScreens} size="xs" variant="ghost" />}
        >
          <LinkIcon aria-hidden />
          <span className="@max-md:hidden">{SHARE}</span>
        </PopoverTrigger>
      </Tip>
      <PopoverPopup align="end" side="bottom" width="md">
        <div className="grid min-w-0 gap-3">
          <PopoverTitle>Public link</PopoverTitle>
          <PublicLinkPanel
            leaves={leaves}
            onAgain={link.again}
            onMake={link.make}
            onTurnOff={link.turnOff}
            onUpdate={link.update}
            opens={DESIGN_LINK_OPENS}
            view={view}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

const bytesOf = (files: ReadonlyMap<string, Uint8Array>) =>
  [...files.values()].reduce((sum, bytes) => sum + bytes.byteLength, 0);

/** What the link will not carry, in one line before the press; or why it cannot be made. */
function leavesWords(
  files: ReadonlyMap<string, { readonly text: string }>,
  assets: ReadonlyMap<string, unknown>,
  refused: string | null,
): { readonly words: string; readonly blocks: boolean } | null {
  if (refused !== null) return { words: `Too large for a link. ${refused}`, blocks: true };
  const { fonts, outside } = linkLeaves({
    assets: assets.keys(),
    texts: [...files.values()].map((each) => each.text),
  });
  const said: string[] = [];
  if (fonts.length > 0)
    said.push(
      `${listWords(fonts)} ${oneOrMany(fonts.length, "stays", "stay")} behind, so the visitor's own font stands in (a link takes woff2 and woff fonts)`,
    );
  if (outside > 0)
    said.push(`${countWords(outside, "thing")} the screens load from other sites will not show`);
  return said.length === 0 ? null : { words: `${listWords(said)}.`, blocks: false };
}
