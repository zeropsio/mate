/**
 * The app's own theme beside the design's: found, not typed (the file it was last brought in from,
 * else the app's likeliest stylesheet, a choice only when there are several), what differs said in
 * one line, and one press that brings it in and remembers the file, as one change.
 */
import {
  MANIFEST_FILE,
  readManifest,
  THEME_FILE,
  writeManifest,
} from "@t3tools/shared/design/format";
import { bringInTheme, themeCandidates, themeDifferences } from "@t3tools/shared/design/tokens";
import { countWords } from "@t3tools/shared/listWords";
import { useEffect, useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";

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

/** A file as a person knows it: its name, never its path. */
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** How many differences are listed under the line; the rest are brought in alike. */
const LISTED = 4;

/** The app's stylesheet's theme into the design's, and its file remembered: one change. */
export function bringInAppTheme(store: DesignSessionStore, file: string, css: string) {
  store.getState().changeDesign({
    files: [
      {
        file: THEME_FILE,
        apply: (text) => bringInTheme(text ?? "", css),
        refused: "The theme could not be saved.",
      },
      {
        file: MANIFEST_FILE,
        apply: (text) => writeManifest(text, { ...readManifest(text), appTheme: file }),
        refused: "The design's settings could not be saved.",
      },
    ],
  });
}

export function AppTheme() {
  const store = useDesignSessionStore();
  const remembered = useDesignSession((s) => s.manifest.appTheme);
  const themeText = useDesignSession((s) => s.files.get(THEME_FILE)?.text ?? "");
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const [found, setFound] = useState<Found>({ kind: "looking" });
  const [picked, setPicked] = useState<string | null>(null);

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

  const differences = useMemo(
    () =>
      found.kind === "found" && found.css !== null ? themeDifferences(themeText, found.css) : [],
    [found, themeText],
  );

  // A foot only where there is something to bring in, or a stylesheet that could not be read.
  if (
    found.kind !== "found" ||
    (found.css !== null && differences.length === 0 && found.candidates.length <= 1)
  ) {
    return null;
  }
  const bringIn = () => {
    if (found.css !== null) bringInAppTheme(store, found.file, found.css);
  };
  return (
    <div className="flex shrink-0 flex-col gap-1.5 border-t border-border p-3">
      {found.candidates.length > 1 && remembered === null ? (
        <ChoiceSelect
          choices={found.candidates.map((file) => ({ value: file, label: fileName(file) }))}
          name="Your app's stylesheet"
          onChoose={setPicked}
          value={found.file}
        />
      ) : null}
      {found.css === null ? (
        <Text variant="meta">{fileName(found.file)} could not be read.</Text>
      ) : differences.length === 0 ? (
        <Text variant="meta">The same as your app's {fileName(found.file)}.</Text>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <Text className="min-w-0 flex-1" variant="meta">
              {countWords(differences.length, "value")} differ from your app's{" "}
              {fileName(found.file)}
            </Text>
            <Button disabled={!mayEdit} onClick={bringIn} size="xs" variant="secondary">
              Bring in
            </Button>
          </div>
          <ul className="flex flex-col gap-0.5">
            {differences.slice(0, LISTED).map((difference) => (
              <li key={`${difference.name}-${difference.theme ?? ""}`}>
                <Text truncate variant="meta">
                  {variableWords(difference.name)}
                  {difference.theme === null ? "" : `, ${difference.theme}`}:{" "}
                  {difference.design ?? "not in the design"} → {difference.app}
                </Text>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
