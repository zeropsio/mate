/**
 * A component linked to its file in the app, as it stands: in step, or which side changed and the
 * press that brings the other along; "Compare with the app" where a page of the app shows it. On
 * the component's row in the Components page and on its card's head.
 */
import { partWords } from "@t3tools/shared/design/parts";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";

import { useDesignApp } from "../app/DesignApp";
import { useCanvasAsk } from "../canvas/canvasAsk";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { useAppText } from "./CodeLinks";
import { bringChangeAsk, buildChangeAsk } from "../asks";
import { linkState, type LinkState } from "./code.logic";

/** A file as a person knows it: its name, never its path. */
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const WORDS: Readonly<Record<LinkState, ((file: string) => string) | null>> = {
  reading: null,
  unseen: null,
  "in-step": (file) => `Same as ${file} in the app`,
  "app-changed": () => "Changed in the app",
  "part-changed": () => "Changed here",
  "both-changed": () => "Changed in the app and here",
  "app-gone": (file) => `${file} is gone from the app`,
  "part-gone": null,
};

/** How a component stands against its file in the app; null when it is linked to none. */
export function useLinkState(part: string): LinkState | null {
  const link = useDesignSession((s) => s.manifest.links[part] ?? null);
  const partText = useDesignSession((s) => s.files.get(part)?.text);
  const appText = useAppText(link?.app ?? null);
  return link === null ? null : linkState(link, partText, appText);
}

/**
 * `quiet`: nothing while it is in step (a mark beside the component says that), only when
 * something is to be done.
 */
export function LinkLine({
  part,
  quiet = false,
}: {
  readonly part: string;
  readonly quiet?: boolean;
}) {
  const store = useDesignSessionStore();
  const link = useDesignSession((s) => s.manifest.links[part] ?? null);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const page = useDesignSession(
    (s) => s.manifest.live.find((each) => each.screen === part) ?? null,
  );
  const state = useLinkState(part);
  const ask = useCanvasAsk();
  const app = useDesignApp();
  if (link === null || state === null || (quiet && state === "in-step")) return null;
  const words = WORDS[state]?.(fileName(link.app));
  if (words === undefined) return null;
  const about = {
    design: store.getState().path,
    part,
    name: partWords(part.slice(part.lastIndexOf("/") + 1).replace(/\.html$/u, "")),
    app: link.app,
  };
  const changedThere = state === "app-changed" || state === "both-changed";
  const changedHere = state === "part-changed" || state === "both-changed";
  const unlink = () =>
    store.getState().changeManifest((manifest) => ({
      ...manifest,
      links: Object.fromEntries(Object.entries(manifest.links).filter(([file]) => file !== part)),
    }));
  return (
    // The state in words on its own line, wrapped and never cut; its presses together under it, so
    // a narrow card never strands one press alone on a line.
    <div className="flex min-w-0 flex-col gap-1">
      <Text variant="meta">{words}</Text>
      <span className="flex flex-wrap items-center gap-1.5 empty:hidden">
        {mayEdit && ask && changedThere ? (
          <Button onClick={() => ask(bringChangeAsk(about))} size="2xs" variant="secondary">
            Bring it in
          </Button>
        ) : null}
        {mayEdit && ask && changedHere ? (
          <Button onClick={() => ask(buildChangeAsk(about))} size="2xs" variant="secondary">
            Build it
          </Button>
        ) : null}
        {mayEdit && state === "app-gone" ? (
          <Button onClick={unlink} size="2xs" variant="ghost">
            Unlink
          </Button>
        ) : null}
        {app !== null && page !== null && state !== "app-gone" ? (
          <Button onClick={() => app.compare(page)} size="2xs" variant="ghost">
            Compare with the app
          </Button>
        ) : null}
      </span>
    </div>
  );
}
