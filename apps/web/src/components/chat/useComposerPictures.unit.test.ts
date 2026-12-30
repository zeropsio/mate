// @vitest-environment happy-dom

import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { act, createElement, type ComponentProps, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished } from "vite-plus/test";

import {
  hydrateImagesFromPersisted,
  persistableImageAttachments,
  useComposerDraftStore,
} from "../../composerDraftStore";
import { INLINE_PICTURE_PLACEHOLDER, picturesBlockReason } from "../../lib/composerPictures";
import type { ComposerPictureView } from "./ComposerPictureView";
import { type ComposerPictures, useComposerPictures } from "./useComposerPictures";

const thread = scopeThreadRef(EnvironmentId.make("env-ada"), ThreadId.make("pictures"));
const images = () => useComposerDraftStore.getState().getComposerDraft(thread)?.images ?? [];
const errors: string[] = [];
let composer!: ComposerPictures;

function Composer() {
  const shown = useComposerDraftStore((store) => store.getComposerDraft(thread)?.images) ?? [];
  composer = useComposerPictures({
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

// witness: apps/web/src/components/chat/useComposerPictures.tsx |           behind: remake || image.picture.behind === true, →
it("CS-CROPFAILED: A picture whose crop could not be made stops its message or task and says so on itself, after a reload too, until it is made again or removed; breaks: what the person cut out of the picture goes to the Mate or onto the Board", async () => {
  const real = Reflect.get(globalThis, "createImageBitmap");
  let lost = false;
  Reflect.set(globalThis, "createImageBitmap", async () => ({
    ...{ height: 10, close: () => {} },
    get width() {
      if (lost) throw new Error("The bitmap was let go");
      return 20;
    },
  }));
  onTestFinished(() => {
    Reflect.set(globalThis, "createImageBitmap", real);
  });
  const settle = () =>
    act(async () => {
      for (let step = 0; step < 20; step += 1) await Promise.resolve();
    });
  useComposerDraftStore.getState().syncImages(thread, []);
  const source = new File(["pasted"], "shot.png", { type: "image/png" });
  const crop = { x: 0, y: 0, w: 20, h: 10 };
  useComposerDraftStore.getState().insertImage(
    thread,
    INLINE_PICTURE_PLACEHOLDER,
    {
      ...{ type: "image", id: "cut", name: "shot.png", mimeType: "image/png", sizeBytes: 6 },
      ...{ previewUrl: "data:,1", file: source },
      picture: {
        ...{ source, sourceWidth: 20, sourceHeight: 10, crop, marks: [], width: 20, height: 10 },
        ...{ keepOriginal: false, asPasted: false, preparing: true },
      },
    },
    0,
  );
  const leave = open();
  await settle();
  expect(composer.blockReason).toBeNull();

  act(() => composer.open("cut"));
  await settle();
  const view = composer.view as ReactElement<ComponentProps<typeof ComposerPictureView>>;
  act(() =>
    view.props.onChange({ ...view.props.image.picture, crop: { x: 0, y: 0, w: 10, h: 10 } }),
  );
  expect(composer.blockReason).toBe("Picture still preparing");
  lost = true;
  act(() => view.props.onClose());
  await settle();
  const failed = {
    preparing: false,
    failure: "Its crop failed. Crop it again or remove it.",
  };
  expect(composer.blockReason).toBe("Picture could not be prepared");
  expect(composer.chips[0]).toMatchObject(failed);

  // Made again on a page with no canvas to draw it on.
  lost = false;
  act(() => composer.retry("cut"));
  expect(composer.blockReason).toBe("Picture still preparing");
  await settle();
  expect(composer.chips[0]).toMatchObject(failed);

  const reloaded = hydrateImagesFromPersisted(
    await persistableImageAttachments(images(), [], async () => "data:image/png;base64,cGFzdGVk"),
  );
  expect(picturesBlockReason(reloaded)).toBe("Picture could not be prepared");
  act(() => composer.remove("cut"));
  expect(composer.blockReason).toBeNull();
  leave();
});
