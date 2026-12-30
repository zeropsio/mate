/**
 * Share: the design at a public link anyone who holds it opens without signing in, its screens to
 * click through as Export as a website makes them (`siteOf`), fitted to what a link takes
 * (`siteForLink`). Its popover is every link's (`PublicLinkPanel`): before the press it says what
 * anyone may do, how long the link lives and what is sure to stay behind; then the address with
 * Copy, what the export could not pack in beside it (`linkBehind`, from `siteOf`'s own `missing`),
 * Update once the design moved on, and Turn off. Before the address, what it opens: the canvas, or
 * a page playing (`playingAddress`), the one Play starts from, remembered for the design in this
 * browser. Its fonts come as the files they are, with their
 * licences. What stands at the press is published, whoever is drawing. Beside its presses,
 * Download hands the same folder as a zip. A press of its own, with no layout: the canvas gives it
 * its seat.
 */
import { designNameOf } from "../panel/designPointing";
import {
  designLinkVersion,
  linkBehind,
  screensWithForms,
  siteForLink,
} from "@t3tools/shared/design/io/linkSite";
import { playingAddress } from "@t3tools/shared/design/io/handedOn";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import { FolderDownIcon, LinkIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { Spinner } from "~/components/ui/spinner";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { PublicLinkPanel } from "~/components/zerops/PublicLinkPanel";
import { DESIGN_LINK_OPENS } from "~/zerops/appLinks.logic";
import { useDesignLink, type DesignLinkInput } from "~/zerops/useAppLinks";

import { phonePagesAsk, type PreparedAsk } from "../asks";
import { Tip } from "../canvas/Tip";
import { NOTHING_SELECTED, useDesignSession, useDesignSessionStore } from "../designSession";
import { useLinkPlays } from "../designPreferences";
import { withoutPhonePage } from "../versions/phonePage.logic";
import { sessionPages } from "../sessionPages";
import { designFileKind, deviceOfPage, MANIFEST_FILE } from "@t3tools/shared/design/format";
import { handedFiles } from "@t3tools/shared/design/io/handedOn";
import { exportSite, siteOf, siteScreensOf } from "./exportActs";
import { designFileAsData } from "./exportRuntime";
import { playFrom } from "./playing";

const SHARE = "Share";

export function SharePress({
  environmentId,
  mayMake,
  whyNot,
  mate,
  onAsk,
}: {
  /** The Mate whose application holds the link. */
  readonly environmentId: DesignLinkInput["environmentId"];
  /**
   * The person may change this Mate's designs; one looking at another person's Mate sees the
   * link there is, and makes or changes none.
   */
  readonly mayMake: boolean;
  /** Why this person makes no link here, where it is not that they only read the project. */
  readonly whyNot?: string | undefined;
  /** The Mate that draws here, and its ask, for the pages a phone lacks; none where nobody draws. */
  readonly mate?: string | undefined;
  readonly onAsk?: ((ask: PreparedAsk) => void) | undefined;
}) {
  const store = useDesignSessionStore();
  const path = useDesignSession((s) => s.path);
  const name = useDesignSession(designNameOf);
  const files = useDesignSession((s) => s.files);
  const assets = useDesignSession((s) => s.assets);
  const live = useDesignSession((s) => s.manifest.live.length);
  const hasScreens = useDesignSession((s) => s.screens.length > 0);
  const places = useDesignSession((s) => s.places);
  const slides = useDesignSession((s) => s.manifest.slides);
  const [open, setOpen] = useState(false);
  const [packing, setPacking] = useState(false);
  const [plays, setPlays] = useLinkPlays(`${environmentId}\u0000${path}`);
  // The page the address plays from: where Play starts, of the pages the link holds.
  const selection = useDesignSession((s) => s.selection);
  const playedPage = useMemo(() => {
    if (!open || !plays) return null;
    const session = { ...store.getState(), files, selection };
    const held = new Set(siteScreensOf(session).held);
    const of = { ...session, screens: session.screens.filter((screen) => held.has(screen)) };
    const from = playFrom(of);
    return from !== null && held.has(from)
      ? from
      : playFrom({ ...of, selection: NOTHING_SELECTED });
  }, [open, plays, store, files, selection]);
  // What the link holds, as its version, the same from every Mate: the texts its builder takes
  // (\`handedFiles\`) by their revisions (digests of their words), the name, where each page stands
  // and the slides, its pictures and fonts by name (a picture's own revision is its time on this
  // Mate's disk). Notes and all else that never leaves the canvas change nothing of it. Read only
  // while the popover is open: links are read then, and its presses are in it.
  const version = useMemo(() => {
    if (!open) return "";
    const texts = new Map([...files].map(([file, each]) => [file, each.text]));
    const screens = [...files.keys()].filter((file) => designFileKind(file) === "screen");
    const stands = screens.map((screen) => {
      const at = places.get(screen);
      return at === undefined ? [screen] : [screen, Math.round(at.x), Math.round(at.y)];
    });
    return designLinkVersion([
      ...Object.keys(handedFiles(texts, screens)).map(
        (file) => [file, files.get(file)?.revision ?? ""] as const,
      ),
      [MANIFEST_FILE, JSON.stringify({ name, slides, stands })],
      ...[...assets.keys()].map((file) => [file, ""] as const),
    ]);
  }, [open, files, assets, places, name, slides]);
  // Too large for a link, as the design stood at its press: a change of it may fit again.
  const [tooLarge, setTooLarge] = useState<{
    readonly version: string;
    readonly words: string;
  } | null>(null);
  const refused = tooLarge?.version === version ? tooLarge.words : null;
  // What the export could not pack in when it last made the link's files: its own answer.
  const [missing, setMissing] = useState<ReadonlyArray<string> | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const link = useDesignLink({
    environmentId,
    design: { path, name, version },
    open,
    build: async () => {
      setTooLarge(null);
      try {
        const site = await siteOf(store);
        if (site === null) return null;
        setMissing(site.missing);
        setLeft(site.left);
        // A font's licence travels with it where the design holds it (`assets/<font>-OFL.txt`).
        const licences = await licencesOf(assets);
        const fitted = siteForLink(new Map([...site.files, ...licences]));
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
  // What stays behind, read only while the popover is open: it reads every text for a form.
  const leaves = useMemo(
    () => (open ? leavesWords(files, live, missing, left, refused) : null),
    [open, files, live, missing, left, refused],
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
          {open ? <PhonePages mate={mate} onAsk={mayMake ? onAsk : undefined} /> : null}
          <PublicLinkPanel
            leaves={leaves}
            onAgain={link.again}
            onMake={link.make}
            onTurnOff={link.turnOff}
            onUpdate={link.update}
            opens={DESIGN_LINK_OPENS}
            view={view}
            {...(whyNot === undefined ? {} : { whyNot })}
            opensAs={{
              choice: <LinkOpensChoice onPlays={setPlays} plays={plays} />,
              address: (url) => (playedPage === null ? url : playingAddress(url, playedPage)),
            }}
            aside={
              // The same folder the link holds, to hand on by hand: Export's Folder, in one press.
              <Button
                aria-busy={packing || undefined}
                disabled={packing}
                onClick={() => {
                  setPacking(true);
                  void exportSite(store).finally(() => setPacking(false));
                }}
                size="sm"
                variant="ghost"
              >
                {packing ? <Spinner /> : <FolderDownIcon />}
                Download
              </Button>
            }
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** What a design's address opens: its canvas, or a page playing. */
export function LinkOpensChoice({
  plays,
  onPlays,
}: {
  readonly plays: boolean;
  readonly onPlays: (plays: boolean) => void;
}) {
  return (
    <ToggleGroup
      aria-label="What the link opens"
      onValueChange={([value]) => {
        if (value === "canvas" || value === "play") onPlays(value === "play");
      }}
      value={[plays ? "play" : "canvas"]}
    >
      <Toggle value="canvas">Canvas</Toggle>
      <Toggle value="play">Play</Toggle>
    </ToggleGroup>
  );
}

/**
 * What a phone opening the link meets: said where pages it shows have no phone page, with the
 * press that asks the Mate for them. Every page that has one: nothing said.
 */
function PhonePages({
  mate,
  onAsk,
}: {
  readonly mate: string | undefined;
  readonly onAsk: ((ask: PreparedAsk) => void) | undefined;
}) {
  const store = useDesignSessionStore();
  const files = useDesignSession((s) => s.files);
  // Read again as the design's files change: what the link holds is read off them.
  const lacking = useMemo(() => {
    const session = { ...store.getState(), files };
    const held = siteScreensOf(session).held;
    return {
      without: withoutPhonePage(
        held,
        (screen) => session.tree(screen)?.head.width ?? null,
        sessionPages(session),
      ),
      none: !held.some((screen) => deviceOfPage(screen, sessionPages(session)) === "phone"),
    };
  }, [store, files]);
  if (lacking.without.length === 0) return null;
  const session = store.getState();
  const screens = lacking.without.map((file) => ({ file, title: session.screenName(file) }));
  const count = lacking.without.length;
  const words = lacking.none
    ? "No phone pages yet"
    : oneOrMany(
        count,
        `${screens[0]!.title} has no phone page`,
        `${countWords(count, "page")} have no phone page`,
      );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Text render={<p />} variant="note">
        {words}
      </Text>
      {onAsk && mate !== undefined ? (
        <Button
          className="-ms-2"
          onClick={() => onAsk(phonePagesAsk(screens))}
          size="xs"
          variant="link"
        >
          {`Ask ${mate} for ${oneOrMany(count, "it", "them")}`}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The design's licence texts under `assets/`, as files of the link, read as an export reads a
 * design's file (`designFileAsData`); one that will not come stays out.
 */
async function licencesOf(
  assets: ReadonlyMap<string, { readonly url: string }>,
): Promise<ReadonlyArray<readonly [string, Uint8Array]>> {
  const texts = [...assets].filter(([file]) => file.toLowerCase().endsWith(".txt"));
  const read = await Promise.all(
    texts.map(async ([file, asset]) => {
      const data = await designFileAsData(asset.url);
      const base64 = data?.split(";base64,")[1];
      if (base64 === undefined) return null;
      const binary = atob(base64);
      return [file, Uint8Array.from(binary, (char) => char.charCodeAt(0))] as const;
    }),
  );
  return read.filter((each) => each !== null);
}

const bytesOf = (files: ReadonlyMap<string, Uint8Array>) =>
  [...files.values()].reduce((sum, bytes) => sum + bytes.byteLength, 0);

/**
 * What the link leaves behind, in one line: before the press what is sure, after it what the export
 * could not pack in too (`missing`, null before); or why it cannot be made.
 */
function leavesWords(
  files: ReadonlyMap<string, { readonly text: string }>,
  live: number,
  missing: ReadonlyArray<string> | null,
  left: number | null,
  refused: string | null,
): { readonly words: string; readonly blocks: boolean } | null {
  if (refused !== null) return { words: `Too large for a link. ${refused}`, blocks: true };
  const said = linkBehind({
    live,
    forms: screensWithForms([...files.values()].map((each) => each.text)),
    missing,
    left,
  });
  if (said.length === 0) return null;
  const words = `${listWords(said)}.`;
  return { words: `${words.charAt(0).toUpperCase()}${words.slice(1)}`, blocks: false };
}
