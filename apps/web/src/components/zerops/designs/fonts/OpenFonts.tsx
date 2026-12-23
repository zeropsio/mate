/**
 * Open fonts in the Font list, as one types: the families the Mate finds for the words typed
 * (`designs.findFonts`), each name drawn in its own face, and the press that takes one into the
 * design (`designs.takeFont`). The Mate looks and fetches: the files, and with each family found
 * its name's own letters in its face; the page asks nobody else.
 */
import { failureWords } from "@t3tools/shared/failureWords";
import { useEffect, useState } from "react";

import type { DesignSession, DesignSessionStore } from "../designSession";

/** How long the field rests before the Mate is asked: a name typed is one question. */
const TYPED_REST_MS = 250;

/** A family as the Mate names it (`DesignSession.findFonts`). */
export type OpenFont = Awaited<ReturnType<DesignSession["findFonts"]>>[number];

export type OpenFontsFound =
  | { readonly state: "idle" | "looking" }
  | { readonly state: "found"; readonly fonts: ReadonlyArray<OpenFont> }
  | { readonly state: "away"; readonly said: string };

/** The open families the Mate finds for what was typed, two letters or more; idle without a Mate. */
export function useOpenFonts(session: DesignSessionStore | null, typed: string): OpenFontsFound {
  const [found, setFound] = useState<OpenFontsFound>({ state: "idle" });
  const query = typed.trim();
  useEffect(() => {
    if (session === null || query.length < 2) {
      setFound({ state: "idle" });
      return;
    }
    let stale = false;
    setFound({ state: "looking" });
    const timer = setTimeout(() => {
      session
        .getState()
        .findFonts(query)
        .then(
          (fonts) => !stale && setFound({ state: "found", fonts }),
          (error: unknown) =>
            !stale &&
            setFound({
              state: "away",
              said: failureWords(error, "Open fonts cannot be reached."),
            }),
        );
    }, TYPED_REST_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, session]);
  return found;
}

/** The name an open family's sample is loaded under into this app. */
const openSampleFamily = (family: string) => `mate open ${family}`;

const samples = new Map<string, Promise<boolean>>();

/** Loads an open family's sample under its own name; answers whether it could be read. */
function loadSample(font: OpenFont & { readonly sample: string }): Promise<boolean> {
  const held = samples.get(font.id);
  if (held) return held;
  const face = new FontFace(openSampleFamily(font.family), `url(${JSON.stringify(font.sample)})`, {
    unicodeRange: [...new Set(font.family)]
      .map((letter) => `U+${letter.codePointAt(0)!.toString(16)}`)
      .join(","),
  });
  document.fonts.add(face);
  const loading = face.load().then(
    () => true,
    () => false,
  );
  samples.set(font.id, loading);
  return loading;
}

/**
 * An open family's name in its own face, from the sample the Mate found with it; in the list's
 * face until it is read, and where none came.
 */
export function OpenFontName({ font }: { readonly font: OpenFont }) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (font.sample === undefined) return;
    let stale = false;
    void loadSample({ ...font, sample: font.sample }).then((came) => !stale && setDrawn(came));
    return () => {
      stale = true;
    };
  }, [font]);
  return (
    <span
      className="min-w-0 flex-1 truncate"
      style={
        drawn ? { fontFamily: `"${openSampleFamily(font.family)}", var(--font-sans)` } : undefined
      }
    >
      {font.family}
    </span>
  );
}

const named = new Map<string, Promise<OpenFont | undefined>>();

/**
 * A family the design names but holds no file of (a theme's import), drawn by the sample the
 * Mate finds for its name: asked once per family, in the list's face until it is read.
 */
export function FamilyName({
  session,
  family,
}: {
  readonly session: DesignSessionStore;
  readonly family: string;
}) {
  const [font, setFont] = useState<OpenFont | undefined>(undefined);
  useEffect(() => {
    let stale = false;
    const key = family.toLowerCase();
    let asking = named.get(key);
    if (asking === undefined) {
      asking = session
        .getState()
        .findFonts(family)
        .then(
          (fonts) => fonts.find((each) => each.family.toLowerCase() === key),
          () => undefined,
        );
      named.set(key, asking);
    }
    void asking.then((found) => !stale && setFont(found));
    return () => {
      stale = true;
    };
  }, [family, session]);
  return font === undefined ? (
    <span className="min-w-0 truncate">{family}</span>
  ) : (
    <OpenFontName font={font} />
  );
}
