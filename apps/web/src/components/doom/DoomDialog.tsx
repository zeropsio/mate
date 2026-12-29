import { useEffect, useRef, useState, type ReactNode } from "react";

import { useDoomWearer, type DoomWearer } from "~/zerops/doomWearer";
import { useCallStore } from "~/zerops/voice/call/callSession";

import { Dialog, DialogMediaClose, DialogMediaPopup } from "../ui/dialog";
import { Failure } from "../ui/failure";
import { Kbd } from "../ui/kbd";
import { Loading } from "../ui/loading";
import type { Cheat } from "./doom";
import { drawDoomFaces, type DoomFaces } from "./doomFace";
import { DOOM_HOME, readDoomFile, unpacked } from "./doomFiles";

export type DoomStanding = "loading" | "ready" | "failed";

/** The game in a frame of its own origin: it reaches neither Mate's page nor any server. */
function DoomFrame({
  cheat,
  wearer,
  onStanding,
  onLeave,
}: {
  readonly cheat: Cheat;
  readonly wearer: DoomWearer;
  readonly onStanding: (standing: DoomStanding) => void;
  readonly onLeave: () => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [files, setFiles] = useState<{
    readonly engine: ArrayBuffer;
    readonly data: ArrayBuffer;
    readonly faces: DoomFaces;
  } | null>(null);
  // The game reads its pictures once, at its start: a face that comes later is for the next one.
  const [firstWearer] = useState(wearer);

  useEffect(() => {
    const stop = new AbortController();
    Promise.all([
      readDoomFile("engine.wasm", stop.signal),
      readDoomFile("freedoom.bin", stop.signal).then(unpacked),
    ])
      .then(([engine, data]) => {
        if (!stop.signal.aborted) setFiles({ engine, data, faces: drawDoomFaces(firstWearer) });
      })
      .catch((cause: unknown) => {
        if (stop.signal.aborted) return;
        console.error("Doom could not be read.", cause);
        onStanding("failed");
      });
    return () => stop.abort();
  }, [firstWearer, onStanding]);

  useEffect(() => {
    const onMessage = (event: MessageEvent<{ readonly kind?: string } | null>) => {
      const frame = frameRef.current;
      if (frame === null || event.source !== frame.contentWindow) return;
      const kind = event.data?.kind;
      if (kind === "leave") onLeave();
      else if (kind === "failed") onStanding("failed");
      else if (kind === "ready") {
        onStanding("ready");
        frame.focus();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onLeave, onStanding]);

  useEffect(() => {
    if (!loaded || files === null) return;
    // A call's microphone would hear the game.
    const call = useCallStore.getState().session?.call.link;
    const sound = call === undefined || call === "ended";
    frameRef.current?.contentWindow?.postMessage({ kind: "start", ...files, cheat, sound }, "*", [
      files.engine,
      files.data,
    ]);
  }, [cheat, files, loaded]);

  return (
    <iframe
      ref={frameRef}
      title="Doom"
      sandbox="allow-scripts allow-pointer-lock"
      allow="autoplay"
      referrerPolicy="no-referrer"
      className="block size-full border-0"
      onLoad={() => setLoaded(true)}
      src={`${DOOM_HOME}index.html`}
    />
  );
}

/** The dark stage the game stands on, with its keys under it where there is a keyboard. */
export function DoomView({
  standing,
  onClose,
  children,
}: {
  readonly standing: DoomStanding;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogMediaPopup aria-label="Doom">
        <div className="flex size-full flex-col bg-stage pt-4 text-stage-foreground pointer-coarse:portrait:pt-28">
          <div className="relative min-h-0 flex-1">
            {standing === "failed" ? (
              <div className="grid size-full place-items-center px-4 text-center">
                <Failure cause="Doom didn't start." size="line">
                  Close it and type the code again.
                </Failure>
              </div>
            ) : (
              children
            )}
            {standing === "loading" ? (
              <Loading className="absolute inset-0" label="Doom" shape="area" />
            ) : null}
          </div>
          <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-3 text-caption text-stage-foreground/64 pointer-coarse:hidden">
            <span>
              <Kbd tone="ink">Mouse</Kbd> or <Kbd tone="ink">← →</Kbd> turns
            </span>
            <span>
              <Kbd tone="ink">W A S D</Kbd> moves
            </span>
            <span>
              <Kbd tone="ink">Click</Kbd> or <Kbd tone="ink">Space</Kbd> fires
            </span>
            <span>
              <Kbd tone="ink">E</Kbd> or <Kbd tone="ink">right click</Kbd> opens doors
            </span>
            <span>
              <Kbd tone="ink">1–7</Kbd> change gun
            </span>
            <span>
              <Kbd tone="ink">Esc</Kbd> leaves
            </span>
          </p>
          <DialogMediaClose label="Close Doom" />
        </div>
      </DialogMediaPopup>
    </Dialog>
  );
}

export function DoomDialog(props: { readonly cheat: Cheat; readonly onClose: () => void }) {
  return <DoomGame {...props} wearer={useDoomWearer()} />;
}

export function DoomGame({
  cheat,
  wearer,
  onClose,
}: {
  readonly cheat: Cheat;
  readonly wearer: DoomWearer;
  readonly onClose: () => void;
}) {
  const [standing, setStanding] = useState<DoomStanding>("loading");
  return (
    <DoomView standing={standing} onClose={onClose}>
      <DoomFrame cheat={cheat} wearer={wearer} onLeave={onClose} onStanding={setStanding} />
    </DoomView>
  );
}
