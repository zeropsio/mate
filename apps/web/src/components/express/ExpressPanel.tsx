/**
 * The panel's Adobe Express: start a design, edit a picture or make one from words, or continue a
 * design a conversation's link named. What the person saves lands in their message as a picture
 * the agent can look at; what the conversation holds of Express is listed to open again.
 */
import { PICTURE_CANVASES, type PictureAsk } from "@t3tools/shared/agentCards";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ImagePlusIcon, LayoutTemplateIcon, PencilIcon, SparklesIcon } from "lucide-react";
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from "react";

import { useMateImage } from "~/assets/MateImages";
import { pictureAnswerWords, pictureAskSource } from "../ask/pictureAsk.logic";
import { Button } from "../ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Card } from "../ui/card";
import { Failure } from "../ui/failure";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import type { ExpressHistoryEntry } from "./expressHistory.logic";
import { ExpressMark } from "./ExpressMark";
import { type ExpressOpenRequest, useExpressOpen } from "./expressOpen";
import {
  EXPRESS_EXPORTS,
  type ExpressCallbacks,
  expressAssetFile,
  expressClientId,
  expressExports,
  loadExpress,
  resetExpress,
} from "./expressSdk";
import { Text } from "~/components/ui/text";

type Stage =
  | { readonly kind: "idle" }
  | { readonly kind: "opening" }
  | { readonly kind: "open" }
  | { readonly kind: "failed"; readonly details: string };

type SavedPicture = Extract<ExpressHistoryEntry, { readonly kind: "picture" }>;

/** How much of the history the panel shows; older entries stay in the conversation. */
const HISTORY_SHOWN = 12;
/** A history tile's picture: about 190 px at twice the pixels. */
const TILE_PICTURE = { width: 384, height: 384 } as const;

/** Adobe's canvas for each a picture ask can start on: its `CanvasType`, or a size it has none for. */
const CANVAS_TYPES: Readonly<
  Record<keyof typeof PICTURE_CANVASES, string | { width: number; height: number; unit: "px" }>
> = {
  "link-preview": { width: 1200, height: 630, unit: "px" },
  "page-banner": { width: 1920, height: 640, unit: "px" },
  "email-header": "EmailHeader",
  logo: "Logo",
};

type AskStep = Extract<ExpressOpenRequest, { readonly kind: "ask" }>;

const dataUrlOf = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () =>
      reject(reader.error ?? new Error("Unreadable picture.")),
    );
    reader.readAsDataURL(file);
  });

const pictureAsset = (data: string) => ({ type: "image", dataType: "base64", data }) as const;

export function ExpressPanel({
  mate,
  environmentId,
  threadId,
  history,
  onAttach,
  onAnswer,
  onEditingChange,
}: {
  /** The Mate's name, for the line saying where a saved design goes. */
  readonly mate: string | undefined;
  /** The Mate the conversation's pictures are read from. */
  readonly environmentId: EnvironmentId | null;
  /** The conversation a picture ask's pictures are read in. */
  readonly threadId: ThreadId | null;
  /** A picture ask's answer: its pictures and the words that tell the Mate what they are. */
  readonly onAnswer: (files: File[], words: string) => void;
  /** What the conversation holds of Express, newest first (`expressHistoryOf`). */
  readonly history: ReadonlyArray<ExpressHistoryEntry>;
  readonly onAttach: (files: File[]) => void;
  /** Adobe's editor opened or closed: it is a desktop tool, and the host gives it room while open. */
  readonly onEditingChange?: (editing: boolean) => void;
}) {
  const containerId = `express-${useId().replaceAll(":", "")}`;
  const pictureInput = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  // A saved picture with no design to return to opens again from its file, read when asked.
  const [reopening, setReopening] = useState<SavedPicture | null>(null);
  const pending = useExpressOpen((state) => state.pending);
  const clientId = expressClientId ?? "";

  // A picture ask's step whose picture is being read before Express opens on it.
  const [reading, setReading] = useState<{ readonly step: AskStep; readonly path: string } | null>(
    null,
  );
  const work = useExpressOpen((state) => state.work);

  const callbacks: ExpressCallbacks = {
    onPublish: (_intent, params) => {
      setStage({ kind: "idle" });
      const file = expressAssetFile(params);
      if (file !== null) onAttach([file]);
    },
    onCancel: () => setStage({ kind: "idle" }),
    onError: (error) => setStage({ kind: "failed", details: String(error) }),
  };
  // A picture ask's save goes straight back to the Mate, named for the step it answers.
  const answering = ({ ask, step }: AskStep): ExpressCallbacks => ({
    onPublish: (_intent, params) => {
      setStage({ kind: "idle" });
      work(null);
      const file = expressAssetFile(params, { key: ask.key, step });
      if (file === null) return;
      onAnswer(
        [file],
        pictureAnswerWords(ask, step, { kind: "express", prompt: params.prompt?.trim() }),
      );
    },
    onCancel: () => {
      setStage({ kind: "idle" });
      work(null);
    },
    onError: (error) => {
      setStage({ kind: "failed", details: String(error) });
      work(null);
    },
  });
  const answerLabel = `Use for ${mate ?? "this Mate"}`;
  // `fill` mounts Adobe's frame into the panel edge to edge, with no backdrop or frame of its own.
  const container = { mode: "fill", parentElementId: containerId } as const;

  const launch = async (open: (sdk: Awaited<ReturnType<typeof loadExpress>>) => void) => {
    const replacing = stage.kind === "open" || stage.kind === "opening";
    // Whatever opens now replaces any picture ask step that was open.
    work(null);
    setStage({ kind: "opening" });
    try {
      if (replacing) await resetExpress();
      open(await loadExpress(clientId));
      setStage({ kind: "open" });
    } catch (error) {
      setStage({ kind: "failed", details: String(error) });
    }
  };

  const newDesign = () =>
    void launch((sdk) => sdk.editor.create({}, { callbacks }, EXPRESS_EXPORTS, container));
  const editAgain = (projectId: string) =>
    void launch((sdk) =>
      sdk.editor.edit({ documentId: projectId }, { callbacks }, EXPRESS_EXPORTS, container),
    );
  const fromWords = () =>
    void launch((sdk) =>
      sdk.module.createImageFromText({ appVersion: "2", callbacks }, EXPRESS_EXPORTS, container),
    );
  const editPicture = (file: Blob) => {
    void dataUrlOf(file).then((data) =>
      launch((sdk) =>
        sdk.module.editImage(
          { asset: pictureAsset(data) },
          { appVersion: "2", callbacks },
          EXPRESS_EXPORTS,
          container,
        ),
      ),
    );
  };
  // A picture ask's step opens set up as the Mate wrote it, from its picture when it has one.
  const openStep = async (request: AskStep, picture: Blob | undefined) => {
    const { ask } = request;
    const app = {
      callbacks: answering(request),
      metaData: { ask: ask.key, step: `${request.step}` },
    };
    const exports = expressExports(answerLabel);
    let data: string | undefined;
    try {
      data = picture === undefined ? undefined : await dataUrlOf(picture);
    } catch (error) {
      setStage({ kind: "failed", details: String(error) });
      return;
    }
    await launch((sdk) => {
      openAsk(sdk, ask, app, exports, data);
      // Its card says it is open in Express once Adobe took it.
      work({ key: ask.key, step: request.step });
    });
  };
  const openAsk = (
    sdk: Awaited<ReturnType<typeof loadExpress>>,
    ask: PictureAsk,
    app: { readonly callbacks: ExpressCallbacks; readonly metaData: Record<string, string> },
    exports: ReturnType<typeof expressExports>,
    data: string | undefined,
  ) => {
    switch (ask.kind) {
      case "generate":
        // A prompt starts Adobe generating at once.
        sdk.module.createImageFromText(
          {
            ...app,
            appVersion: "2",
            promptText: ask.prompt,
            imageDimensions: { aspectRatio: ask.shape },
            ...(data === undefined ? {} : { imageStyleReference: pictureAsset(data) }),
          },
          exports,
          container,
        );
        return;
      case "edit":
        if (data === undefined) throw new Error("The picture to edit could not be read.");
        sdk.module.editImage(
          { asset: pictureAsset(data), intent: ask.tool },
          { ...app, appVersion: "2" },
          exports,
          container,
        );
        return;
      case "design": {
        const canvas = ask.canvas === undefined ? {} : { canvasSize: CANVAS_TYPES[ask.canvas] };
        const editor = {
          ...app,
          selectedCategory: "templates",
          ...(ask.templates === undefined ? {} : { categorySearchText: ask.templates }),
        };
        if (data === undefined) sdk.editor.create(canvas, editor, exports, container);
        else
          sdk.editor.createWithAsset(
            { ...canvas, asset: pictureAsset(data) },
            editor,
            exports,
            container,
          );
        return;
      }
    }
  };
  // What the conversation asked for (a design its link named, a picture to edit) opens here once,
  // whether the tab was open or opened for it.
  const openNamed = useEffectEvent((request: ExpressOpenRequest & { readonly id: number }) => {
    useExpressOpen.getState().take(request.id);
    if (request.kind === "design") editAgain(request.documentId);
    else if (request.kind === "picture") editPicture(request.picture);
    else {
      const path = pictureAskSource(request.ask, request.step);
      if (path === undefined) void openStep(request, undefined);
      else setReading({ step: request, path });
    }
  });
  useEffect(() => {
    if (pending !== null) openNamed(pending);
  }, [pending]);
  const editing = stage.kind === "open" || stage.kind === "opening";
  const reportEditing = useEffectEvent((value: boolean) => onEditingChange?.(value));
  useEffect(() => {
    if (!editing) return;
    reportEditing(true);
    return () => reportEditing(false);
  }, [editing]);

  if (expressClientId === null) return null;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col" data-express-panel={stage.kind}>
      {/* Adobe's frame lands here; it stays mounted so a flow never loses its parent. */}
      <div
        className="relative min-h-0 flex-1 overflow-hidden [&>*]:absolute [&>*]:inset-0"
        hidden={!editing}
        id={containerId}
      />
      {editing ? null : (
        <div className="@container flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pt-5 pb-4">
          <header className="flex items-center gap-3">
            <ExpressMark className="size-10 shrink-0 rounded-control shadow-xs/10" />
            <div className="flex min-w-0 flex-col">
              <h2 className="text-emphasis font-semibold">Adobe Express</h2>
              <Text render={<p />} variant="description">
                {`Design here; what you save goes into your message to ${mate ?? "this Mate"}.`}
              </Text>
            </div>
          </header>

          {stage.kind === "failed" ? (
            <Failure cause="Adobe Express could not open." details={stage.details} />
          ) : null}

          <div className="grid grid-cols-1 gap-2 @lg:grid-cols-3">
            <ExpressTile
              icon={<LayoutTemplateIcon />}
              line="Start from a blank canvas or an Adobe Express template."
              onClick={newDesign}
              title="Make a design"
            />
            <ExpressTile
              icon={<ImagePlusIcon />}
              line="Remove background, crop it, add text."
              onClick={() => pictureInput.current?.click()}
              title="Edit image"
            />
            <ExpressTile
              icon={<SparklesIcon />}
              line="Describe it, and Adobe Firefly draws it."
              onClick={fromWords}
              title="Generate image"
            />
          </div>
          <input
            accept="image/png,image/jpeg"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file !== undefined) editPicture(file);
            }}
            ref={pictureInput}
            type="file"
          />

          {history.length === 0 ? null : (
            <section className="flex flex-col gap-2">
              <Text render={<h3 />} variant="label">
                In this conversation
              </Text>
              <div className="grid grid-cols-2 gap-2 @md:grid-cols-3">
                {history
                  .slice(0, HISTORY_SHOWN)
                  .map((entry) =>
                    entry.kind === "design" ? (
                      <LinkedDesign
                        entry={entry}
                        key={entry.key}
                        onOpen={() => editAgain(entry.documentId)}
                      />
                    ) : (
                      <SavedDesign
                        entry={entry}
                        environmentId={environmentId}
                        key={entry.key}
                        onEdit={() =>
                          entry.documentId === undefined
                            ? setReopening(entry)
                            : editAgain(entry.documentId)
                        }
                        reopening={reopening?.key === entry.key}
                      />
                    ),
                  )}
              </div>
            </section>
          )}
          {reading === null || environmentId === null || threadId === null ? null : (
            <AskPictureReader
              environmentId={environmentId}
              key={`${reading.step.ask.key}:${reading.step.step}`}
              onFailed={(details) => {
                setReading(null);
                setStage({ kind: "failed", details });
              }}
              onRead={(picture) => {
                const step = reading.step;
                setReading(null);
                void openStep(step, picture);
              }}
              path={reading.path}
              threadId={threadId}
            />
          )}
          {reopening === null || environmentId === null ? null : (
            <PictureReader
              environmentId={environmentId}
              key={reopening.key}
              onFailed={(details) => {
                setReopening(null);
                setStage({ kind: "failed", details });
              }}
              onRead={(picture) => {
                setReopening(null);
                editPicture(picture);
              }}
              picture={reopening}
            />
          )}

          {/* Adobe's credit line, and its trademark attribution (its partner brand guide). */}
          <footer className="mt-auto grid gap-1.5">
            <Text className="flex items-center gap-2" render={<p />} variant="note">
              <ExpressMark className="size-4 rounded-mark" />
              <span>Powered by Adobe Express · saving asks for your Adobe account</span>
            </Text>
            <Text render={<p />} variant="meta">
              Adobe, Adobe Express, and the Adobe Express logo are either registered trademarks or
              trademarks of Adobe in the United States and/or other countries.
            </Text>
          </footer>
        </div>
      )}
    </div>
  );
}

function ExpressTile(props: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly line: string;
  readonly onClick: () => void;
}) {
  return (
    <Card>
      <Row
        className="@lg:flex-col"
        lead={<LogoTile>{props.icon}</LogoTile>}
        line={props.line}
        lineWraps
        onClick={props.onClick}
        pressable
        render={<button type="button" />}
        title={props.title}
      />
    </Card>
  );
}

function SavedDesign({
  entry,
  environmentId,
  onEdit,
  reopening,
}: {
  readonly entry: SavedPicture;
  readonly environmentId: EnvironmentId | null;
  readonly onEdit: () => void;
  readonly reopening: boolean;
}) {
  const { url } = useMateImage(
    environmentId === null
      ? null
      : { environmentId, resource: entry.picture, rendition: TILE_PICTURE },
  );
  return (
    <PictureFrame className="group/saved aspect-square" render={<figure />} size="control">
      {url === undefined ? null : (
        // The whole design on its mat: a design is never cropped to fill its tile, and under a
        // finger, where its press stands from the start, it stands above the press.
        <span className="flex size-full p-3 pointer-coarse:pb-12">
          <img alt={entry.name} className="size-full object-contain drop-shadow-sm" src={url} />
        </span>
      )}
      <span
        className="absolute inset-x-2 bottom-2 flex opacity-0 transition-opacity group-hover/saved:opacity-100 focus-within:opacity-100 data-reopening:opacity-100 pointer-coarse:opacity-100"
        data-reopening={reopening || undefined}
      >
        <Button
          className="w-full"
          disabled={reopening}
          onClick={onEdit}
          size="xs"
          variant="secondary"
        >
          <PencilIcon aria-hidden="true" />
          {reopening ? "Opening…" : "Edit again"}
        </Button>
      </span>
    </PictureFrame>
  );
}

/** A design the Mate linked that no saved picture stands for yet. */
function LinkedDesign({
  entry,
  onOpen,
}: {
  readonly entry: Extract<ExpressHistoryEntry, { readonly kind: "design" }>;
  readonly onOpen: () => void;
}) {
  return (
    <Button className="block aspect-square" onClick={onOpen} variant="bare">
      <PictureFrame className="size-full" size="control">
        <span className="flex size-full flex-col items-center justify-center gap-2 p-3 text-center">
          <ExpressMark className="size-8 rounded-control" />
          <span className="line-clamp-2 text-caption font-medium leading-4">
            {entry.words ?? "Adobe Express design"}
          </span>
          {entry.words === undefined ? (
            <span className="font-mono text-muted-foreground text-caption leading-4">
              {entry.documentId.slice(-7)}
            </span>
          ) : null}
        </span>
      </PictureFrame>
    </Button>
  );
}

/** Reads the full file of a picture a Mate's picture ask names by its path. */
function AskPictureReader({
  environmentId,
  threadId,
  path,
  onRead,
  onFailed,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly path: string;
  readonly onRead: (picture: Blob) => void;
  readonly onFailed: (details: string) => void;
}) {
  const { read } = useMateImage({
    environmentId,
    resource: { _tag: "media-file", threadId, path },
    rendition: "original",
  });
  const settle = useEffectEvent((value: typeof read) => {
    if (value.kind === "ready") onRead(value.blob);
    else if (value.kind === "failed") onFailed(`${path}: ${value.reason}`);
  });
  useEffect(() => settle(read), [read]);
  return null;
}

/** Reads a saved picture's full file (its kept original when the composer had to fit it). */
function PictureReader({
  environmentId,
  picture,
  onRead,
  onFailed,
}: {
  readonly environmentId: EnvironmentId;
  readonly picture: SavedPicture;
  readonly onRead: (picture: Blob) => void;
  readonly onFailed: (details: string) => void;
}) {
  const { read } = useMateImage({
    environmentId,
    resource: picture.original ?? picture.picture,
    rendition: "original",
  });
  const settle = useEffectEvent((value: typeof read) => {
    if (value.kind === "ready") onRead(value.blob);
    else if (value.kind === "failed") onFailed(value.reason);
  });
  useEffect(() => settle(read), [read]);
  return null;
}
