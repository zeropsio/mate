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
  isTailwindConfig,
  tailwindConfigTheme,
  themeAgreed,
  themeCandidates,
  themeDifferences,
  themeStanding,
  writeDifferences,
  type ThemeDifference,
} from "@t3tools/shared/design/tokens";
import { wroteAppFile } from "@t3tools/shared/design/model";
import { withAppTextStyles } from "@t3tools/shared/design/textStyles";
import { oneOrMany } from "@t3tools/shared/listWords";
import { useEffect, useMemo, useState } from "react";
import { createStore, useStore, type StoreApi } from "zustand";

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

/**
 * The app's theme as a stylesheet: the file's own text, a Tailwind config's written colours as
 * the variables they make (read, never run), and beside a stylesheet the config's colours under
 * it, so the stylesheet's own value wins where both state one. null: the file could not be read.
 */
async function appThemeText(
  state: Pick<ReturnType<DesignSessionStore["getState"]>, "appFile" | "appFiles">,
  file: string,
): Promise<string | null> {
  const text = await state.appFile(file);
  if (text === null) return null;
  if (isTailwindConfig(file)) return tailwindConfigTheme(text);
  const config = (await state.appFiles("tailwind.config")).find(isTailwindConfig);
  const colours =
    config === undefined ? "" : tailwindConfigTheme((await state.appFile(config)) ?? "");
  return colours === "" ? text : `${colours}\n${text}`;
}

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
          brought = withAppTextStyles(
            writeDifferences(text ?? "", only ?? themeDifferences(text ?? "", css)),
            css,
          );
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

const NOT_READ: AppThemeRead = {
  found: { kind: "looking" },
  differences: [],
  pick: () => undefined,
};

/** One read of the app's theme per open design, whoever shows it. */
const reads = new WeakMap<DesignSessionStore, StoreApi<AppThemeRead>>();
const readOf = (store: DesignSessionStore) => {
  const held = reads.get(store) ?? createStore<AppThemeRead>(() => NOT_READ);
  reads.set(store, held);
  return held;
};

/** The app's theme against the design's, as its one reader (`AppThemeReader`) last read it. */
export function useAppTheme(): AppThemeRead {
  return useStore(readOf(useDesignSessionStore()));
}

/**
 * The canvas's one reader of the app's theme: it reads while the Variables page is shown or the
 * design's theme came from the app (its drawn pages say where the two differ), and every surface
 * that speaks of the app's theme reads its answer (`useAppTheme`).
 */
export function AppThemeReader() {
  const store = useDesignSessionStore();
  const active = useDesignSession(
    (s) => s.manifest.appTheme !== null || (s.layersOpen && s.columnPage === "variables"),
  );
  const read = useAppThemeReading(active);
  useEffect(() => {
    readOf(store).setState(read, true);
  }, [read, store]);
  return null;
}

/**
 * Reads the app's theme while `active` (again when a turn ended that wrote it), and keeps the record of what both hold
 * alike once the theme came from the app, written by a person who may edit, outside their undo.
 */
function useAppThemeReading(active: boolean): AppThemeRead {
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
    if (!active) return;
    let current = true;
    const state = store.getState();
    void (async () => {
      const candidates =
        remembered !== null
          ? [remembered]
          : themeCandidates([
              ...(await state.appFiles("css")),
              ...(await state.appFiles("tailwind.config")).filter(isTailwindConfig),
            ]);
      const file = picked ?? candidates[0];
      if (!current) return;
      if (file === undefined) {
        setFound({ kind: "none" });
        return;
      }
      const css = await appThemeText(state, file);
      if (current) setFound({ kind: "found", candidates, file, css });
    })();
    return () => {
      current = false;
    };
  }, [active, picked, remembered, store]);
  useEffect(() => {
    if (written === null || watched === null) return;
    let current = true;
    void appThemeText(store.getState(), watched).then((css) => {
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
  return useMemo(() => ({ found, differences, pick: setPicked }), [differences, found]);
}

/** How the design's theme stands against the app's, in a line's words. */
const standingWords = (read: AppThemeRead & { readonly found: { readonly kind: "found" } }) => {
  const { found, differences } = read;
  const { side, buildCount } = themeStanding(differences);
  return found.css === null
    ? `${fileName(found.file)} could not be read.`
    : side === null
      ? `The same as your app's ${fileName(found.file)}`
      : side === "unseen"
        ? `${String(differences.length)} ${oneOrMany(differences.length, "differs", "differ")} from your app`
        : side === "here"
          ? `${String(buildCount)} changed here`
          : side === "app"
            ? "Changed in the app"
            : "Changed in the app and here";
};

/**
 * One quiet line: how the design's theme stands against the app's, and at its end the presses
 * that bring one side along. The file is named under the pointer: the line keeps to what differs.
 * Nothing until the app's theme is found.
 */
export function AppThemeLine({ read }: { readonly read: AppThemeRead }) {
  const { found } = read;
  if (found.kind !== "found") return null;
  return (
    <div className="flex min-h-7 min-w-0 flex-1 items-center gap-x-2">
      <Tooltip>
        <TooltipTrigger render={<Text className="min-w-0 flex-1" truncate variant="meta" />}>
          {standingWords({ ...read, found })}
        </TooltipTrigger>
        <TooltipPopup>{`Your app's ${fileName(found.file)}`}</TooltipPopup>
      </Tooltip>
      <AppThemeActs read={read} />
    </div>
  );
}

/** The Variables page's head: the line, only while it has something to offer, and the stylesheet's choice. */
export function AppTheme({ read }: { readonly read: AppThemeRead }) {
  const remembered = useDesignSession((s) => s.manifest.appTheme);
  const { found, differences } = read;

  if (found.kind !== "found") return null;
  const choosing = found.candidates.length > 1 && remembered === null;
  if (found.css !== null && differences.length === 0 && !choosing) return null;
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
      <AppThemeLine read={read} />
    </div>
  );
}

/**
 * The two ways a difference goes, wherever the app's theme is spoken of: the app's values brought
 * into the design at once, the design's built into the app's stylesheet by the Mate, as one ask the
 * person reads and sends. Nothing where neither is to do, or for one who may only look.
 */
export function AppThemeActs({ read }: { readonly read: AppThemeRead }) {
  const store = useDesignSessionStore();
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const ask = useCanvasAsk();
  const { found, differences } = read;
  if (found.kind !== "found" || !mayEdit) return null;
  const { toBring, toBuild, bringCount, buildCount } = themeStanding(differences);
  const css = found.css;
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
    <>
      {css !== null && toBring.length > 0 ? (
        <Button
          onClick={() => bringInAppTheme(store, found.file, css, toBring)}
          size="2xs"
          variant="secondary"
        >
          {oneOrMany(bringCount, "Bring it in", "Bring them in")}
        </Button>
      ) : null}
      {ask && toBuild.length > 0 ? (
        <Button onClick={build} size="2xs" variant="secondary">
          {oneOrMany(buildCount, "Build it", "Build them")}
        </Button>
      ) : null}
    </>
  );
}
