// The photo editor's code, fetched when a picture is first opened in it and never before: it is
// not one of the app's warmed surfaces (`appChunk`), so a canvas that never edits a photo loads
// nothing of it. A chunk a later deploy removed recovers as every needed file does.
import { lazy, Suspense } from "react";

import { Spinner } from "~/components/ui/spinner";
import { neededFile } from "~/lib/staleChunk";

import type { PhotoInDesign } from "./photoInDesign";

const LazyPhotoEditor = lazy(() =>
  neededFile(import("./PhotoEditor")).then((module) => ({ default: module.PhotoEditor })),
);

/** The editor, its spinner over the area it takes while its code comes; `photo`: on a design's picture. */
export function OpenPhotoEditor({ photo }: { readonly photo?: PhotoInDesign }) {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 grid place-items-center bg-background">
          <Spinner aria-label="Opening the photo editor" size="lg" />
        </div>
      }
    >
      <LazyPhotoEditor {...(photo ? { photo } : {})} />
    </Suspense>
  );
}
