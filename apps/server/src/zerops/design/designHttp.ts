// @effect-diagnostics nodeBuiltinImport:off
/**
 * The design addresses an agent reads from inside the container (`SPEC` of the design canvas):
 * the guide, the styles, a screen's page and the sheet, for `zerops_browser` and `curl`. Only a
 * request from the container itself is answered (`localRequest.ts`), on the server's own port.
 * `tailwind.js` is what the screen and the sheet load for their rules: the canvas's own pages carry
 * theirs.
 */
import * as NodeModule from "node:module";

import type { DesignError } from "@t3tools/contracts";
import { MANIFEST_FILE, neighbourPath, readManifest } from "@t3tools/shared/design/format";
import { DESIGN_GUIDE } from "@t3tools/shared/design/guide";
import { SHADER_GALLERY } from "@t3tools/shared/design/shaders/gallery";
import { DESIGN_STYLES, loadDesignStyle } from "@t3tools/shared/design/styles";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { localRequest } from "../localRequest.ts";
import { DESIGN_ROUTE_PREFIX } from "./designFiles.ts";
import { Designs, type DesignRead } from "./Designs.ts";
import { screenPage, sheetPage, TAILWIND_PATH } from "./designPages.ts";

/** A design page runs its own scripts at an origin of its own, never the Mate's. */
const PAGE = {
  contentType: "text/html; charset=utf-8",
  headers: { "Cache-Control": "no-store", "Content-Security-Policy": "sandbox allow-scripts" },
};

const STATUS_OF: Record<DesignError["failure"], number> = {
  not_found: 404,
  outside_workspace: 400,
  not_a_design_file: 400,
  too_large: 413,
  unreadable: 503,
  unwritable: 503,
  not_saved: 503,
  not_now: 409,
  unconfirmed: 504,
};

const refusal = (error: DesignError) =>
  HttpServerResponse.text(`${error.message}\n`, { status: STATUS_OF[error.failure] });

/** The package's own file, read once: the packed server carries the package (`cli-external-packages.ts`). */
const tailwindFile = NodeModule.createRequire(import.meta.url).resolve("@tailwindcss/browser");

export const designRouteLayer = Layer.unwrap(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const tailwind = yield* Effect.cached(fs.readFileString(tailwindFile));
    return HttpRouter.add(
      "GET",
      `${DESIGN_ROUTE_PREFIX}*`,
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const url = HttpServerRequest.toURL(request);
        if (Option.isNone(url)) return HttpServerResponse.text("Bad Request", { status: 400 });
        const route = url.value.pathname;
        const query = url.value.searchParams;

        if (!(yield* localRequest)) return HttpServerResponse.empty({ status: 403 });

        if (route === TAILWIND_PATH) {
          return yield* tailwind.pipe(
            Effect.map((script) =>
              HttpServerResponse.text(script, {
                contentType: "text/javascript; charset=utf-8",
                headers: { "Cache-Control": "public, max-age=86400" },
              }),
            ),
            Effect.catchCause((cause) =>
              Effect.logError("Tailwind's browser build could not be read", { cause }).pipe(
                Effect.as(HttpServerResponse.text("Not Found", { status: 404 })),
              ),
            ),
          );
        }

        const name = route.slice(DESIGN_ROUTE_PREFIX.length);
        if (name === "guide")
          return HttpServerResponse.text(DESIGN_GUIDE, {
            contentType: "text/markdown; charset=utf-8",
          });
        if (name === "styles") return HttpServerResponse.jsonUnsafe(DESIGN_STYLES);
        if (name.startsWith("styles/")) {
          // `styles/<id>/theme.css`: its theme alone, for an agent to copy in one command.
          const [id = "", part] = name.slice("styles/".length).split("/");
          const style = yield* Effect.promise(() => loadDesignStyle(decodeURIComponent(id)));
          if (style === null || (part !== undefined && part !== "theme.css"))
            return HttpServerResponse.text("No such style\n", { status: 404 });
          return part === "theme.css"
            ? HttpServerResponse.text(style.theme, { contentType: "text/css; charset=utf-8" })
            : HttpServerResponse.jsonUnsafe(style);
        }
        if (name === "shaders")
          return HttpServerResponse.jsonUnsafe(
            SHADER_GALLERY.map(({ id, name: title, feel }) => ({ id, name: title, feel })),
          );
        if (name.startsWith("shaders/")) {
          const shader = SHADER_GALLERY.find(
            (candidate) => candidate.id === decodeURIComponent(name.slice("shaders/".length)),
          );
          return shader === undefined
            ? HttpServerResponse.text("No such shader\n", { status: 404 })
            : HttpServerResponse.text(shader.text, { contentType: "text/plain; charset=utf-8" });
        }
        if (name !== "screen" && name !== "sheet")
          return HttpServerResponse.text("Not Found", { status: 404 });

        const design = query.get("design");
        if (design === null) return HttpServerResponse.text("Name the design\n", { status: 400 });
        const showTheme = query.get("theme");
        const designs = yield* Designs;
        // A design's library is read as it stands; one that is gone draws as no library.
        const withLibrary = (read: DesignRead) => {
          const library = readManifest(read.state.files.get(MANIFEST_FILE)?.text ?? null).library;
          return library === null
            ? Effect.succeed({ ...read, library: null })
            : designs.read(neighbourPath(read.path, library)).pipe(
                Effect.map((found): DesignRead | null => found),
                Effect.catchTags({ DesignError: () => Effect.succeed(null) }),
                Effect.map((found) => ({ ...read, library: found })),
              );
        };
        return yield* designs.read(design).pipe(
          Effect.flatMap(withLibrary),
          Effect.map((read) => {
            if (name === "sheet")
              return HttpServerResponse.text(sheetPage({ ...read, showTheme }), PAGE);
            const page = screenPage({ ...read, screen: query.get("screen") ?? "", showTheme });
            return page === null
              ? HttpServerResponse.text("No such screen in this design\n", { status: 404 })
              : HttpServerResponse.text(page, PAGE);
          }),
          Effect.catchTags({ DesignError: (error) => Effect.succeed(refusal(error)) }),
        );
      }),
    );
  }),
);
