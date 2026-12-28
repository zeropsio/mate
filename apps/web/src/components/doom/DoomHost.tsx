import { CatchBoundary } from "@tanstack/react-router";
import { lazy, Suspense, useEffect } from "react";

import { letterIsFree } from "../chat/typeToFocus";
import { isTerminalFocused } from "../../lib/terminalFocus";
import { closeDoom, keyedCheat, openDoom, useDoom } from "./doom";

const DoomDialog = lazy(() =>
  import("./DoomDialog").then((module) => ({ default: module.DoomDialog })),
);

/** The game's own code didn't arrive: nothing opens, and the page stands as it was. */
function NoGame() {
  useEffect(closeDoom, []);
  return null;
}

/** Hears a cheat typed with no field in focus, and shows the game once one was typed anywhere. */
export function DoomHost() {
  const cheat = useDoom((state) => state.cheat);

  useEffect(() => {
    const read = keyedCheat();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.key === "Shift" || event.key === "CapsLock") return;
      const cheat = read(letterIsFree(event) && !isTerminalFocused() ? event.key : "");
      if (cheat !== null) openDoom(cheat);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      closeDoom();
    };
  }, []);

  return cheat === null ? null : (
    <CatchBoundary getResetKey={() => cheat} errorComponent={NoGame}>
      <Suspense>
        <DoomDialog cheat={cheat} onClose={closeDoom} />
      </Suspense>
    </CatchBoundary>
  );
}
