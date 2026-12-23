/**
 * Finding an open font by its name, inside the Font list: a field, the families the Mate found
 * for what was typed, and a press on one takes it into the design. The Mate looks and fetches
 * (`designs.findFonts`, `designs.takeFont`); the page asks nobody else. While a family is
 * fetched its line wears the spinner; the list keeps its height.
 */
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords } from "@t3tools/shared/listWords";
import { useEffect, useState } from "react";

import { Input } from "~/components/ui/input";
import { MenuItem } from "~/components/ui/menu";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

import type { DesignSession, DesignSessionStore } from "../designSession";
import { takeOpenFont } from "./designFonts";

/** How long the field rests before the Mate is asked: a name typed is one question. */
const TYPED_REST_MS = 250;

/** A family as the Mate names it (`DesignSession.findFonts`). */
type OpenFont = Awaited<ReturnType<DesignSession["findFonts"]>>[number];

type Found =
  | { readonly state: "idle" | "looking" }
  | { readonly state: "found"; readonly fonts: ReadonlyArray<OpenFont> }
  | { readonly state: "away"; readonly said: string };

export function OpenFonts({
  session,
  onTaken,
}: {
  readonly session: DesignSessionStore;
  /** A family stands in the design now. */
  readonly onTaken: (family: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<Found>({ state: "idle" });
  const [taking, setTaking] = useState<string | null>(null);
  const query = typed.trim();
  useEffect(() => {
    if (query.length < 2) {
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
  const take = (font: OpenFont) => {
    if (taking !== null) return;
    setTaking(font.id);
    void takeOpenFont(session, font.id).then((family) => {
      setTaking(null);
      if (family !== null) onTaken(family);
    });
  };
  return (
    <div className="flex w-64 flex-col gap-1">
      <div className="relative">
        <Input
          aria-label="An open font's name"
          autoFocus
          onChange={(event) => setTyped(event.currentTarget.value)}
          // Letters are the field's: the list around it would take them as a jump to a line.
          onKeyDown={(event) => {
            if (event.key.length === 1 || event.key === "Backspace" || event.key === "Delete") {
              event.stopPropagation();
            }
          }}
          placeholder="Fraunces, Cormorant…"
          size="field"
          value={typed}
        />
        {found.state === "looking" ? (
          <span className="pointer-events-none absolute inset-y-0 end-2 flex items-center">
            <Spinner />
          </span>
        ) : null}
      </div>
      {found.state === "found" && found.fonts.length === 0 ? (
        <Text className="px-2 py-1" variant="meta">
          No open font is called that.
        </Text>
      ) : null}
      {found.state === "away" ? (
        <Text className="px-2 py-1" variant="meta">
          {found.said}
        </Text>
      ) : null}
      {found.state === "found"
        ? found.fonts.map((font) => (
            <MenuItem
              closeOnClick={false}
              disabled={taking !== null && taking !== font.id}
              key={font.id}
              onClick={() => take(font)}
            >
              <span className="min-w-0 flex-1 truncate">{font.family}</span>
              {taking === font.id ? (
                <Spinner />
              ) : (
                <Text variant="meta">
                  {[font.category.replaceAll("-", " "), countWords(font.weights.length, "weight")]
                    .filter(Boolean)
                    .join(", ")}
                </Text>
              )}
            </MenuItem>
          ))
        : null}
    </div>
  );
}
