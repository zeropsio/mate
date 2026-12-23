/**
 * The app's own theme beside the design's: found, not typed (the file it was last brought in from,
 * else the app's likeliest stylesheet, a choice only when there are several). Which values differ,
 * and which side changed each since both held it alike, is said quietly on each variable's row; the
 * page's head says it once with the press that brings the other side along, as a linked component
 * does: values changed in the app are brought in here, values changed here are built into the app
 * by the Mate.
 */
import {
  MANIFEST_FILE,
  readManifest,
  THEME_FILE,
  writeManifest,
} from "@t3tools/shared/design/format";
import {
  themeAgreed,
  themeCandidates,
  themeDifferences,
  themeStanding,
  writeDifferences,
  type ThemeDifference,
} from "@t3tools/shared/design/tokens";
import { wroteAppFile } from "@t3tools/shared/design/model";
import { oneOrMany } from "@t3tools/shared/listWords";
import { useEffect, useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { buildThemeAsk } from "../asks";
import { useCanvasAsk } from "../canvas/canvasAsk";
import { useDesignSession, useDesignSessionStore, type DesignSessionStore } from "../designSession";
import { ChoiceSelect } from "../inspector/InspectorParts";
import { variableWords } from "./variables.logic";

type Found =
  | { readonly kind: "looking" }
  | { readonly kind: "none" }
  | {
      readonly kind: "found";
      readonly candidates: ReadonlyArray<string>;
      readonly file: string;
      /** null: the file could not be read. */
      readonly css: string | null;
    };

/** The app's theme as the Variables page shows it. */
export interface AppThemeRead {
  readonly found: Found;
  /** Each value the app states otherwise, with the side that changed it. */
  readonly differences: ReadonlyArray<ThemeDifference>;
  readonly pick: (file: string) => void;
}

/** A file as a person knows it: its name, never its path. */
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const sameRecord = (a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The app's stylesheet's values into the design's theme (every difference, or those given), its
 * file remembered and what both now hold alike recorded: one change.
 */
export function bringInAppTheme(
  store: DesignSessionStore,
  file: string,
  css: string,
  only?: ReadonlyArray<ThemeDifference>,
) {
  // The theme's change runs before the manifest's: the record is taken from the theme it wrote.
  let brought: string | null = null;
  store.getState().changeDesign({
    files: [
      {
        file: THEME_FILE,
        apply: (text) => {
          brought = writeDifferences(text ?? "", only ?? themeDifferences(text ?? "", css));
          return brought;
        },
        refused: "The theme could not be saved.",
      },
      {
        file: MANIFEST_FILE,
        apply: (text) => {
          const manifest = readManifest(text);
          return writeManifest(text, {
            ...manifest,
            appTheme: file,
            appThemeAt:
              brought === null
                ? manifest.appThemeAt
                : themeAgreed(brought, css, manifest.appThemeAt),
          });
        },
        refused: "The design's settings could not be saved.",
      },
    ],
  });
}

/**
 * Reads the app's theme while the Variables page is shown (again when a turn ended that wrote it), and keeps the record of what both hold
 * alike once the theme came from the app, written by a person who may edit, outside their undo.
 */
export function useAppTheme(): AppThemeRead {
  const store = useDesignSessionStore();
  const remembered = useDesignSession((s) => s.manifest.appTheme);
  const agreed = useDesignSession((s) => s.manifest.appThemeAt);
  const themeText = useDesignSession((s) => s.files.get(THEME_FILE)?.text ?? "");
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const [found, setFound] = useState<Found>({ kind: "looking" });
  const [picked, setPicked] = useState<string | null>(null);
  // The page is shown: a turn that ended having written the stylesheet has it read again.
  const watched = picked ?? remembered;
  const written = useDesignSession((s) =>
    watched !== null && wroteAppFile(s.appWrites, watched) ? (s.appWrites?.run ?? null) : null,
  );

  useEffect(() => {
    let current = true;
    const state = store.getState();
    void (async () => {
      const candidates =
        remembered !== null ? [remembered] : themeCandidates(await state.appFiles("css"));
      const file = picked ?? candidates[0];
      if (!current) return;
      if (file === undefined) {
        setFound({ kind: "none" });
        return;
      }
      const css = await state.appFile(file);
      if (current) setFound({ kind: "found", candidates, file, css });
    })();
    return () => {
      current = false;
    };
  }, [picked, remembered, store]);
  useEffect(() => {
    if (written === null || watched === null) return;
    let current = true;
    void store
      .getState()
      .appFile(watched)
      .then((css) => {
        if (current)
          setFound((was) => (was.kind === "found" && was.file === watched ? { ...was, css } : was));
      });
    return () => {
      current = false;
    };
  }, [store, watched, written]);

  // Which side changed a value is known only for a theme that came from the app.
  const css = found.kind === "found" && found.file === remembered ? found.css : null;
  useEffect(() => {
    if (!mayEdit || css === null || sameRecord(themeAgreed(themeText, css, agreed), agreed)) return;
    store.getState().changeManifest(
      (manifest) => ({
        ...manifest,
        appThemeAt: themeAgreed(themeText, css, manifest.appThemeAt),
      }),
      { history: false },
    );
  }, [agreed, css, mayEdit, store, themeText]);

  const differences = useMemo(
    () =>
      found.kind === "found" && found.css !== null
        ? themeDifferences(themeText, found.css, found.file === remembered ? agreed : {})
        : [],
    [agreed, found, remembered, themeText],
  );
  return { found, differences, pick: setPicked };
}

/** The head's line: what differs from the app's theme, and the press that brings one side along. */
export function AppTheme({ read }: { readonly read: AppThemeRead }) {
  const store = useDesignSessionStore();
  const remembered = useDesignSession((s) => s.manifest.appTheme);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const ask = useCanvasAsk();
  const { found, differences } = read;

  if (found.kind !== "found") return null;
  const choosing = found.candidates.length > 1 && remembered === null;
  if (found.css !== null && differences.length === 0 && !choosing) return null;

  const { side, toBring, toBuild, bringCount, buildCount } = themeStanding(differences);
  const css = found.css;
  const words =
    css === null
      ? `${fileName(found.file)} could not be read.`
      : side === null
        ? `The same as your app's ${fileName(found.file)}.`
        : side === "unseen"
          ? `${String(differences.length)} ${oneOrMany(differences.length, "differs", "differ")} from your app`
          : side === "here"
            ? `${String(buildCount)} changed here`
            : side === "app"
              ? "Changed in the app"
              : "Changed in the app and here";
  const build = () =>
    ask?.(
      buildThemeAsk({
        design: store.getState().path,
        app: found.file,
        changed: toBuild.map((each) => ({
          words: variableWords(each.name),
          name: each.name,
          theme: each.theme,
          value: each.design,
        })),
      }),
    );
  return (
    <div className="flex shrink-0 flex-col gap-1.5 px-3 pb-2">
      {choosing ? (
        <ChoiceSelect
          choices={found.candidates.map((file) => ({ value: file, label: fileName(file) }))}
          name="Your app's stylesheet"
          onChoose={read.pick}
          value={found.file}
        />
      ) : null}
      {/* One quiet line under the find field, its press at the line's end. */}
      <div className="flex min-h-7 min-w-0 items-center gap-x-2">
        {/* The file is named under the pointer: the line keeps to what differs. */}
        <Tooltip>
          <TooltipTrigger render={<Text className="min-w-0 flex-1" truncate variant="meta" />}>
            {words}
          </TooltipTrigger>
          <TooltipPopup>{`Your app's ${fileName(found.file)}`}</TooltipPopup>
        </Tooltip>
        {mayEdit && css !== null && toBring.length > 0 ? (
          <Button
            onClick={() => bringInAppTheme(store, found.file, css, toBring)}
            size="2xs"
            variant="secondary"
          >
            {oneOrMany(bringCount, "Bring it in", "Bring them in")}
          </Button>
        ) : null}
        {mayEdit && ask && toBuild.length > 0 ? (
          <Button onClick={build} size="2xs" variant="secondary">
            {oneOrMany(buildCount, "Build it", "Build them")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
