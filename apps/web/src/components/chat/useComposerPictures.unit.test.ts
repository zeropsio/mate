// @vitest-environment happy-dom

import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "../../composerDraftStore";
import { INLINE_PICTURE_PLACEHOLDER } from "../../lib/composerPictures";
import { useComposerPictures } from "./useComposerPictures";

const thread = scopeThreadRef(EnvironmentId.make("env-ada"), ThreadId.make("pictures"));
const images = () => useComposerDraftStore.getState().getComposerDraft(thread)?.images ?? [];
const errors: string[] = [];

function Composer() {
  const shown = useComposerDraftStore((store) => store.getComposerDraft(thread)?.images) ?? [];
  useComposerPictures({
    draftTarget: thread,
    environmentId: null,
    images: shown,
    uploadsByImageId: {},
    editorRef: { current: null },
    draftWords: () => INLINE_PICTURE_PLACEHOLDER,
    promptRef: { current: INLINE_PICTURE_PLACEHOLDER },
    onPromptWritten: () => {},
    refusal: () => null,
    onError: (message) => errors.push(message),
  });
  return null;
}

function open() {
  const root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(Composer)));
  return () => act(() => root.unmount());
}

// witness: apps/web/src/components/chat/useComposerPictures.tsx | if (copy === undefined || copy !== tokens.current.get(id)) void makeCopy(id); →
it("CS-LEFTPREPARING: A picture whose composer closed before its copy was made gets the copy from the composer opened next; breaks: it says it is still preparing for good, or goes without what was drawn on it", async () => {
  const decoded: Array<(bitmap: unknown) => void> = [];
  const real = Reflect.get(globalThis, "createImageBitmap");
  Reflect.set(
    globalThis,
    "createImageBitmap",
    () => new Promise<unknown>((resolve) => decoded.push(resolve)),
  );
  const source = new File(["pasted"], "shot.png", { type: "image/png" });
  const crop = { x: 0, y: 0, w: 20, h: 10 };
  useComposerDraftStore.getState().insertImage(
    thread,
    INLINE_PICTURE_PLACEHOLDER,
    {
      ...{ type: "image", id: "shot", name: "shot.png", mimeType: "image/png", sizeBytes: 6 },
      ...{ previewUrl: "data:,1", file: source },
      picture: {
        ...{ source, sourceWidth: 20, sourceHeight: 10, crop, marks: [], width: 20, height: 10 },
        ...{ keepOriginal: false, asPasted: false, preparing: true },
      },
    },
    0,
  );
  const settle = (at: number, width: number) =>
    act(async () => {
      decoded[at]?.({
        ...{ height: 10, close: () => {} },
        get width() {
          if (width === 0) throw new Error("The bitmap was let go");
          return width;
        },
      });
      for (let step = 0; step < 20; step += 1) await Promise.resolve();
    });

  const leave = open();
  leave();
  await settle(0, 0);
  expect(images()[0]?.picture?.preparing).toBe(true);
  expect(errors).toEqual([]);

  const leaveAgain = open();
  await settle(1, 20);
  expect(images()[0]?.picture).toMatchObject({ preparing: false, asPasted: true });
  leaveAgain();
  Reflect.set(globalThis, "createImageBitmap", real);
});
