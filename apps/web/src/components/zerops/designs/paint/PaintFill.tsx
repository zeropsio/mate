/**
 * The selection's fills: a shader over everything, then the background layers top first, each with
 * its opacity and blend, then the base colour. And what a script draws in it, with its inputs.
 */
import type { ScreenEdit } from "@t3tools/shared/design/model";
import { themedValue } from "@t3tools/shared/design/tokens";
import {
  inputAttribute,
  SCRIPT_ATTRIBUTE,
  SHADER_ATTRIBUTE,
  type CodeInput,
} from "@t3tools/shared/design/shaders/code";
import {
  galleryFile,
  SHADER_GALLERY,
  type GalleryShader,
} from "@t3tools/shared/design/shaders/gallery";
import { galleryScriptFile, SCRIPT_GALLERY } from "@t3tools/shared/design/scripts/gallery";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CropIcon,
  EllipsisIcon,
  LayersIcon,
  MinusIcon,
  PlusIcon,
  SparklesIcon,
  UploadIcon,
} from "lucide-react";
import { use, useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import {
  Menu,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { FieldBar, FieldBarPress } from "~/components/ui/field-bar";
import { SelectButton } from "~/components/ui/select";
import { ScrubField } from "~/components/ui/scrub-field";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { GradientEditor } from "../inspector/GradientEditor";
import {
  attributeEdit,
  BLEND_MODES,
  colorNames,
  drawnColors,
  sharedOf,
  styleEdit,
  tokenLabel,
} from "../inspector/inspector.logic";
import {
  Choices,
  ColorProp,
  IconPress,
  InspectorDrawnIn,
  InspectorRow,
  PlainValue,
  InspectorSection,
  variableSwatches,
  SwitchRow,
  useClearOfChosen,
  type InspectorHands,
} from "../inspector/InspectorParts";
import { newPictureEdits, wordsOfPicture } from "@t3tools/shared/design/pictures";
import { CodeInputs, SHADER_GALLERY_WIDTH, ShaderGallery } from "./CodeParts";
import { FillHandles } from "./FillHandles";
import { PictureCrop } from "./PictureCrop";
import {
  fillName,
  fillSwatch,
  newMesh,
  opacityOf,
  readFills,
  withOpacity,
  writeFills,
  type Fill,
  type FillLayer,
  type MeshPoint,
  type PictureFit,
} from "./fills.logic";
import { usePaint } from "./paintDesign";
import { usePaintPreview, useScriptDrawn } from "./usePaintFrame";

/** A picture fill of `file`, covering its box. */
const newPicture = (file: string): Fill => ({
  kind: "picture",
  file,
  fit: "cover",
  position: { x: 50, y: 50 },
  tile: 0,
  zoom: 1,
});

/**
 * Picks a picture from the person's disk and puts it in the design, then hands its file on. The
 * browser's own file chooser: one input made for the press, never in the page.
 */
function useUpload() {
  const design = usePaint();
  return (then: (file: string) => void) => {
    const put = design.upload;
    if (put === null) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.addEventListener("change", () => {
      const picked = input.files?.[0];
      if (picked) void put(picked).then((file) => then(file));
    });
    input.click();
  };
}

const BLEND_NAMES = (mode: string) => mode[0]!.toUpperCase() + mode.slice(1).replaceAll("-", " ");

/** A picture of the design, small, at a line's height beside its words. */
function PictureMark({ file }: { readonly file: string }) {
  const url = usePaint().pictureUrl(file);
  return (
    <PictureFrame className="size-5 shrink-0" size="mark">
      {url === null ? null : <img alt="" className="size-full object-cover" src={url} />}
    </PictureFrame>
  );
}

/**
 * A picture element's picture: a photo from the person's computer first, then the design's own
 * pictures, each shown small beside its words.
 */
function PictureChoice({
  file,
  disabled,
  onChoose,
}: {
  /** null: the selected pictures differ. */
  readonly file: string | null;
  readonly disabled: boolean;
  readonly onChoose: (file: string) => void;
}) {
  const { assets, upload: canUpload } = usePaint();
  const upload = useUpload();
  return (
    <Menu>
      <MenuTrigger
        disabled={disabled}
        render={<SelectButton icon={null} size="field" variant="flat" />}
      >
        {file === null || file === "" ? null : <PictureMark file={file} />}
        <span className="truncate">
          {file === null ? "Mixed" : file === "" ? "No picture" : wordsOfPicture(file)}
        </span>
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuItem disabled={canUpload === null} onClick={() => upload(onChoose)}>
          <UploadIcon />
          Use a photo from my computer…
        </MenuItem>
        {assets.length > 0 ? <MenuSeparator /> : null}
        {assets.map((each) => (
          <MenuItem key={each} onClick={() => onChoose(each)}>
            <PictureMark file={each} />
            {wordsOfPicture(each)}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** How a picture element fills its box (`object-fit`). */
const OBJECT_FITS = [
  { value: "cover", label: "Fill" },
  { value: "contain", label: "Fit" },
  { value: "fill", label: "Stretch" },
] as const;

const FITS: ReadonlyArray<{ readonly value: PictureFit; readonly label: string }> = [
  { value: "cover", label: "Fill" },
  { value: "contain", label: "Fit" },
  { value: "stretch", label: "Stretch" },
  { value: "tile", label: "Tile" },
  { value: "crop", label: "Crop" },
];

/** The attributes code puts on an element: its file and each input's value. */
const codeAttributes = (inputs: ReadonlyArray<CodeInput>) =>
  inputs.map((input) => inputAttribute(input.name));

export function PaintFill({ hands }: { readonly hands: InspectorHands }) {
  const design = usePaint();
  const { elements, mayEdit } = hands;
  const shaderSeat = useRef<HTMLButtonElement>(null);
  const shaderClear = useClearOfChosen(hands, SHADER_GALLERY_WIDTH, shaderSeat);
  const ids = elements.map((element) => element.node.id);
  const shaderFile = sharedOf(
    elements,
    (element) => element.node.attributes.get(SHADER_ATTRIBUTE) ?? "",
  );
  const scriptFile = sharedOf(
    elements,
    (element) => element.node.attributes.get(SCRIPT_ATTRIBUTE) ?? "",
  );
  const shader = shaderFile ? design.code.get(shaderFile) : undefined;
  const script = scriptFile ? design.code.get(scriptFile) : undefined;

  const showPreview = usePaintPreview(design.screen);
  /** Shows a scrubbed input on every selected element, in their page only. */
  const previewInput = (input: CodeInput, value: string | null) => {
    for (const id of ids) showPreview(id, inputAttribute(input.name), value);
  };
  /** Sets one code input on every selected element; null takes it back to the file's default. */
  const setInput = (input: CodeInput, value: string | null) =>
    hands.edit(attributeEdit(elements, inputAttribute(input.name), value));

  /** Puts code on the selection: its attribute set, the old code's inputs taken off, the file added. */
  const putCode = (
    attribute: typeof SHADER_ATTRIBUTE | typeof SCRIPT_ATTRIBUTE,
    file: string | null,
    text: string | null,
    old: ReadonlyArray<CodeInput>,
  ) => {
    const edits: ScreenEdit[] = [
      ...codeAttributes(old).map((name) => ({
        kind: "attribute" as const,
        nodes: ids,
        name,
        value: null,
      })),
      { kind: "attribute", nodes: ids, name: attribute, value: file },
    ];
    design.change(
      edits,
      file !== null && text !== null && !design.code.has(file)
        ? new Map([[file, text]])
        : undefined,
    );
  };
  const pickShader = (picked: GalleryShader) =>
    putCode(SHADER_ATTRIBUTE, galleryFile(picked.id), picked.text, shader?.head.inputs ?? []);

  return (
    <>
      {scriptFile !== "" && scriptFile !== null ? (
        <ScriptSection
          file={scriptFile}
          hands={hands}
          inputs={script?.head.inputs ?? []}
          name={script?.head.name ?? scriptFile}
          onRemove={() => putCode(SCRIPT_ATTRIBUTE, null, null, script?.head.inputs ?? [])}
          onPreview={previewInput}
          onSet={setInput}
          onTurnIntoLayers={(node, html) =>
            // Its own elements take the script's place; its inputs go with it. One undo step.
            design.change([
              ...codeAttributes(script?.head.inputs ?? []).map((name) => ({
                kind: "attribute" as const,
                nodes: [node],
                name,
                value: null,
              })),
              { kind: "attribute", nodes: [node], name: SCRIPT_ATTRIBUTE, value: null },
              { kind: "insert", parent: node, index: 0, html },
            ])
          }
          screen={design.screen}
        />
      ) : null}
      <FillLayers
        screen={design.screen}
        hands={hands}
        assets={design.assets}
        fileOf={design.fileOf}
        onAddScript={(id) => {
          const picked = SCRIPT_GALLERY.find((each) => each.id === id);
          if (picked)
            putCode(
              SCRIPT_ATTRIBUTE,
              galleryScriptFile(id),
              picked.text,
              script?.head.inputs ?? [],
            );
        }}
        shader={
          shaderFile === null ? (
            <Text variant="meta">Mixed: each has its own shader</Text>
          ) : shaderFile !== "" ? (
            <>
              <InspectorRow>
                <FieldBar>
                  <Popover onOpenChange={(open) => open && shaderClear.opened()}>
                    <PopoverTrigger
                      disabled={!mayEdit}
                      ref={shaderSeat}
                      render={<FieldBarPress aria-label="Shader" />}
                    >
                      <SparklesIcon />
                      <span className="truncate">
                        {shader?.head.name ?? `${shaderFile} is missing`}
                      </span>
                    </PopoverTrigger>
                    <PopoverPopup {...shaderClear.place}>
                      <ShaderGallery
                        current={
                          SHADER_GALLERY.find((each) => galleryFile(each.id) === shaderFile)?.id ??
                          null
                        }
                        onPick={pickShader}
                        tokens={hands.tokens}
                      />
                    </PopoverPopup>
                  </Popover>
                  <IconPress
                    disabled={!mayEdit}
                    icon={<MinusIcon />}
                    name="Remove the shader"
                    onPress={() => putCode(SHADER_ATTRIBUTE, null, null, shader?.head.inputs ?? [])}
                  />
                </FieldBar>
              </InspectorRow>
              <CodeInputs
                elements={elements}
                inputs={shader?.head.inputs ?? []}
                mayEdit={mayEdit}
                onPreview={previewInput}
                onSet={setInput}
                tokens={hands.tokens}
                usedColors={hands.usedColors}
              />
            </>
          ) : null
        }
        onPickShader={pickShader}
        hasShader={shaderFile !== ""}
      />
    </>
  );
}

function ScriptSection({
  hands,
  file,
  name,
  inputs,
  screen,
  onSet,
  onPreview,
  onRemove,
  onTurnIntoLayers,
}: {
  readonly hands: InspectorHands;
  readonly file: string;
  readonly name: string;
  readonly inputs: ReadonlyArray<CodeInput>;
  readonly screen: string | null;
  readonly onSet: (input: CodeInput, value: string | null) => void;
  readonly onPreview: (input: CodeInput, value: string | null) => void;
  readonly onRemove: () => void;
  readonly onTurnIntoLayers: (node: string, html: string) => void;
}) {
  const first = hands.elements[0];
  const drawn = useScriptDrawn(screen, first?.node.id ?? null);
  const single = hands.elements.length === 1;
  return (
    <InspectorSection
      actions={
        hands.mayEdit ? (
          <>
            <IconPress
              disabled={!single}
              icon={<LayersIcon />}
              name="Turn into layers"
              onPress={() => {
                if (!first) return;
                void drawn().then((html) => {
                  if (html !== null) onTurnIntoLayers(first.node.id, html);
                });
              }}
              reason="Select one element to turn it into layers"
            />
            <IconPress icon={<MinusIcon />} name="Remove the script" onPress={onRemove} />
          </>
        ) : undefined
      }
      title={name}
    >
      {inputs.length === 0 ? <Text variant="meta">{file} has no inputs</Text> : null}
      <CodeInputs
        elements={hands.elements}
        inputs={inputs}
        mayEdit={hands.mayEdit}
        onPreview={onPreview}
        onSet={onSet}
        tokens={hands.tokens}
        usedColors={hands.usedColors}
      />
    </InspectorSection>
  );
}

/** A new gradient's ends when the design has no colours of its own; the person then picks. */
const WHITE = "#ffffff";
const BLACK = "#000000";

/** A new gradient of `kind`, from the design's first colour to its second (or to clear). */
const startingGradient = (
  kind: "linear" | "radial" | "conic",
  colors: ReadonlyArray<string>,
): Fill => ({
  kind: "gradient",
  at: { x: 50, y: 50 },
  gradient: {
    kind,
    angle: kind === "linear" ? 180 : 0,
    stops: [
      { color: colors[0] ?? WHITE, at: 0 },
      { color: colors[1] ?? (colors[0] === undefined ? BLACK : "transparent"), at: 100 },
    ],
  },
});

function FillLayers({
  screen,
  hands,
  assets,
  fileOf,
  shader,
  hasShader,
  onPickShader,
  onAddScript,
}: {
  readonly screen: string | null;
  readonly hands: InspectorHands;
  readonly assets: ReadonlyArray<string>;
  readonly fileOf: (address: string) => string;
  readonly shader: ReactNode;
  readonly hasShader: boolean;
  readonly onPickShader: (shader: GalleryShader) => void;
  readonly onAddScript: (id: string) => void;
}) {
  const drawnIn = use(InspectorDrawnIn);
  const { elements, mayEdit } = hands;
  const [galleryOpen, setGalleryOpen] = useState(false);
  const gallerySeat = useRef<HTMLSpanElement>(null);
  const galleryClear = useClearOfChosen(hands, SHADER_GALLERY_WIDTH, gallerySeat);
  const canUpload = usePaint().upload !== null;
  const upload = useUpload();
  const [active, setActive] = useState<number | null>(null);
  const first = elements[0];
  const valuesOf = (element: NonNullable<typeof first>) => ({
    image: element.declared["background-image"] ?? element.computed["background-image"] ?? "none",
    size: element.computed["background-size"] ?? "auto",
    position: element.computed["background-position"] ?? "0% 0%",
    repeat: element.computed["background-repeat"] ?? "repeat",
    blend: element.computed["background-blend-mode"] ?? "normal",
  });
  const same = sharedOf(elements, (element) => JSON.stringify(valuesOf(element)));
  // The page loads a picture by its address; the file names it by the design's own path.
  const layers = (first === undefined || same === null ? [] : readFills(valuesOf(first))).map(
    (layer): FillLayer =>
      layer.fill.kind === "picture"
        ? { ...layer, fill: { ...layer.fill, file: fileOf(layer.fill.file) } }
        : layer,
  );
  const base = elements.every((element) => {
    const color = element.computed["background-color"] ?? "transparent";
    return !/^(transparent|rgba\(0, 0, 0, 0\)|#0000)$/u.test(color);
  });
  const set = (next: ReadonlyArray<FillLayer>, final = true) => {
    const edit = styleEdit(elements, writeFills(next));
    if (final) {
      hands.edit(edit);
      hands.preview(null);
    } else hands.preview(edit);
  };
  const add = (fill: Fill) => set([{ fill, blend: "normal" }, ...layers]);
  // A picture element is its own picture: its file and how it fits its box.
  const pictures = elements.every((element) => element.node.tag === "img");
  // A video fits, crops and rounds as a picture does; how it plays is its own switches.
  const videos = elements.every((element) => element.node.tag === "video");
  // The design's own colours, its brand first: a new gradient or mesh starts in them.
  const colorTokens = hands.tokens
    .filter((token) => token.kind === "color")
    .toSorted((a, b) => Number(b.name.includes("brand")) - Number(a.name.includes("brand")));
  const colors = colorTokens.map((token) => `var(${token.name})`);
  return (
    <InspectorSection
      actions={
        mayEdit ? (
          <Menu>
            <Tooltip>
              <TooltipTrigger
                render={
                  <MenuTrigger
                    render={<Button aria-label="Add a fill" size="icon-xs" variant="ghost" />}
                  />
                }
              >
                <PlusIcon />
              </TooltipTrigger>
              <TooltipPopup>Add a fill</TooltipPopup>
            </Tooltip>
            <MenuPopup align="end">
              {/* The design's own colours stand beside white: a brand fill is one press (1.8). */}
              {colorTokens.length === 0 || base ? (
                <MenuItem
                  disabled={base}
                  onClick={() => hands.edit(styleEdit(elements, { "background-color": "#ffffff" }))}
                >
                  Colour
                </MenuItem>
              ) : (
                <MenuSub>
                  <MenuSubTrigger>Colour</MenuSubTrigger>
                  <MenuSubPopup>
                    <MenuItem
                      onClick={() =>
                        hands.edit(styleEdit(elements, { "background-color": "#ffffff" }))
                      }
                    >
                      <ColorSwatch value="#ffffff" />
                      White
                    </MenuItem>
                    <MenuSeparator />
                    {colorTokens.map((token) => (
                      <MenuItem
                        key={token.name}
                        onClick={() =>
                          hands.edit(
                            styleEdit(elements, { "background-color": `var(${token.name})` }),
                          )
                        }
                      >
                        <ColorSwatch value={themedValue(token, drawnIn)} />
                        {tokenLabel(token.name)}
                      </MenuItem>
                    ))}
                  </MenuSubPopup>
                </MenuSub>
              )}
              <MenuItem onClick={() => add(startingGradient("linear", colors))}>
                Linear gradient
              </MenuItem>
              <MenuItem onClick={() => add(startingGradient("radial", colors))}>
                Radial gradient
              </MenuItem>
              <MenuItem onClick={() => add(startingGradient("conic", colors))}>
                Angular gradient
              </MenuItem>
              <MenuItem onClick={() => add(newMesh(colors))}>Mesh gradient</MenuItem>
              <MenuSub>
                <MenuSubTrigger>Picture</MenuSubTrigger>
                <MenuSubPopup>
                  <MenuItem
                    disabled={!canUpload}
                    onClick={() => upload((file) => add(newPicture(file)))}
                  >
                    <UploadIcon />
                    Use a photo from my computer…
                  </MenuItem>
                  {assets.length > 0 ? <MenuSeparator /> : null}
                  {assets.map((file) => (
                    <MenuItem key={file} onClick={() => add(newPicture(file))}>
                      <PictureMark file={file} />
                      {wordsOfPicture(file)}
                    </MenuItem>
                  ))}
                </MenuSubPopup>
              </MenuSub>
              <MenuSeparator />
              <MenuItem
                disabled={hasShader}
                onClick={() => {
                  galleryClear.opened();
                  setGalleryOpen(true);
                }}
              >
                Shader…
              </MenuItem>
              <MenuSub>
                <MenuSubTrigger>Drawn by a script</MenuSubTrigger>
                <MenuSubPopup>
                  {SCRIPT_GALLERY.map((script) => (
                    <MenuItem key={script.id} onClick={() => onAddScript(script.id)}>
                      {script.name}
                    </MenuItem>
                  ))}
                </MenuSubPopup>
              </MenuSub>
            </MenuPopup>
          </Menu>
        ) : undefined
      }
      holds={
        layers.length > 0 ||
        base ||
        pictures ||
        videos ||
        same === null ||
        (shader !== null && shader !== undefined)
      }
      title="Fill"
    >
      <Popover onOpenChange={setGalleryOpen} open={galleryOpen}>
        <PopoverTrigger
          nativeButton={false}
          render={<span className="sr-only" ref={gallerySeat} />}
        />
        <PopoverPopup {...galleryClear.place}>
          <ShaderGallery
            current={null}
            onPick={(picked) => {
              setGalleryOpen(false);
              onPickShader(picked);
            }}
            tokens={hands.tokens}
          />
        </PopoverPopup>
      </Popover>
      {shader}
      {pictures || videos ? (
        <>
          {videos ? (
            VIDEO_SWITCHES.map(([attribute, name]) => (
              <SwitchRow
                disabled={!mayEdit}
                key={attribute}
                name={name}
                on={elements.every((element) => element.node.attributes.has(attribute))}
                onChange={(on) => hands.edit(attributeEdit(elements, attribute, on ? "" : null))}
                row={`fill.${attribute}`}
              />
            ))
          ) : (
            <InspectorRow>
              <PictureChoice
                disabled={!mayEdit}
                file={sharedOf(elements, (element) => element.node.attributes.get("src") ?? "")}
                onChoose={(file) =>
                  hands.edit([
                    ...newPictureEdits(
                      elements.map((element) => element.node),
                      file,
                    ),
                  ])
                }
              />
            </InspectorRow>
          )}
          {screen === null ? null : <PictureCrop hands={hands} screen={screen} />}
          <InspectorRow above="Fit" row="fill.fit">
            <Choices
              choices={OBJECT_FITS}
              disabled={!mayEdit}
              name="How the picture fits"
              onChoose={(fit) =>
                hands.edit(styleEdit(elements, { "object-fit": fit === "fill" ? null : fit }))
              }
              value={sharedOf(elements, (element) => {
                const fit = element.computed["object-fit"] ?? "fill";
                return OBJECT_FITS.find((choice) => choice.value === fit)?.value ?? "fill";
              })}
            />
          </InspectorRow>
        </>
      ) : null}
      {same === null ? <Text variant="meta">Mixed: each has its own layers</Text> : null}
      {layers.map((layer, index) => (
        <FillRow
          active={active === index}
          onActivate={() => setActive(index)}
          screen={screen}
          hands={hands}
          assets={assets}
          index={index}
          // A layer's key is its place: a row edited stays the row under the pointer.
          key={index}
          layer={layer}
          layers={layers}
          onSet={set}
        />
      ))}
      {base ? (
        <InspectorRow>
          <ColorProp
            end={
              <IconPress
                disabled={!mayEdit}
                icon={<MinusIcon />}
                name="Remove the colour"
                onPress={() => hands.edit(styleEdit(elements, { "background-color": null }))}
              />
            }
            hands={hands}
            name="Fill colour"
            property="background-color"
          />
        </InspectorRow>
      ) : null}
    </InspectorSection>
  );
}

/** How a video plays, each a switch: its attribute and its name. */
const VIDEO_SWITCHES = [
  ["autoplay", "Plays by itself"],
  ["muted", "Muted"],
  ["loop", "Loops"],
  ["playsinline", "Plays in the page"],
] as const;

function FillRow({
  active,
  onActivate,
  screen,
  hands,
  assets,
  layer,
  layers,
  index,
  onSet,
}: {
  /** Its handles stand on the element: its editor was the last opened. */
  readonly active: boolean;
  readonly onActivate: () => void;
  readonly screen: string | null;
  readonly hands: InspectorHands;
  readonly assets: ReadonlyArray<string>;
  readonly layer: FillLayer;
  readonly layers: ReadonlyArray<FillLayer>;
  readonly index: number;
  readonly onSet: (layers: ReadonlyArray<FillLayer>, final?: boolean) => void;
}) {
  const drawnIn = use(InspectorDrawnIn);
  const held = !hands.mayEdit;
  const layerSeat = useRef<HTMLButtonElement>(null);
  const layerClear = useClearOfChosen(hands, 240 + 2 * 12, layerSeat);
  const replace = (next: FillLayer, final = true) =>
    onSet(
      layers.map((each, at) => (at === index ? next : each)),
      final,
    );
  const move = (by: number) => {
    const next = [...layers];
    const [taken] = next.splice(index, 1);
    if (taken) next.splice(index + by, 0, taken);
    onSet(next);
  };
  const opacity = opacityOf(layer.fill);
  const only = hands.elements.length === 1 ? hands.elements[0] : undefined;
  const label = layer.fill.kind === "picture" ? "Picture" : fillName(layer.fill);
  // One who only looks reads the fill as it is written down.
  if (held) {
    return (
      <InspectorRow row="fill.layer">
        <PlainValue
          label={<ColorSwatch value={drawnColors(fillSwatch(layer.fill), hands.tokens, drawnIn)} />}
        >
          {describe(layer.fill)}
          {opacity === null || opacity >= 1 ? "" : ` · ${String(Math.round(opacity * 100))}%`}
        </PlainValue>
      </InspectorRow>
    );
  }
  return (
    <InspectorRow row="fill.layer">
      <FieldBar>
        {/* While its editor is open, the fill's own handles stand on the element. */}
        {active && screen !== null && only !== undefined && !held ? (
          <FillHandles
            fill={layer.fill}
            node={only.node.id}
            onSet={(fill, final) => replace({ ...layer, fill }, final)}
            screen={screen}
          />
        ) : null}
        <Popover
          onOpenChange={(open) => {
            // Its handles stay on the element once its editor closes: a press on one closes it.
            if (open) {
              layerClear.opened();
              onActivate();
            } else hands.preview(null);
          }}
        >
          <PopoverTrigger
            disabled={held || layer.fill.kind === "other"}
            ref={layerSeat}
            render={<FieldBarPress aria-label={label} />}
          >
            <ColorSwatch value={drawnColors(fillSwatch(layer.fill), hands.tokens, drawnIn)} />
            <span className="truncate">{describe(layer.fill)}</span>
          </PopoverTrigger>
          <PopoverPopup {...layerClear.place}>
            <FillEditor
              assets={assets}
              fill={layer.fill}
              hands={hands}
              onSet={(fill, final) => replace({ ...layer, fill }, final)}
            />
          </PopoverPopup>
        </Popover>
        {/* A picture has no opacity of its own in CSS: its row keeps the room and shows none. */}
        <span className="w-11 shrink-0">
          {opacity === null ? null : (
            <ScrubField
              bare
              disabled={held}
              label={null}
              max={100}
              min={0}
              name={`${fillName(layer.fill)} opacity`}
              onCommit={(value) =>
                replace({ ...layer, fill: withOpacity(layer.fill, Number.parseFloat(value) / 100) })
              }
              onPreview={(value) =>
                value === null
                  ? hands.preview(null)
                  : replace(
                      { ...layer, fill: withOpacity(layer.fill, Number.parseFloat(value) / 100) },
                      false,
                    )
              }
              unit="%"
              value={`${Math.round(opacity * 100)}%`}
            />
          )}
        </span>
        <Menu>
          <MenuTrigger
            disabled={held}
            render={
              <Button aria-label={`${fillName(layer.fill)}: more`} size="icon-xs" variant="ghost" />
            }
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuRadioGroup
              onValueChange={(blend) => replace({ ...layer, blend: String(blend) })}
              value={layer.blend}
            >
              <MenuGroupLabel>Blend</MenuGroupLabel>
              {BLEND_MODES.map((mode) => (
                <MenuRadioItem closeOnClick key={mode} value={mode}>
                  {BLEND_NAMES(mode)}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
            <MenuSeparator />
            <MenuItem disabled={index === 0} onClick={() => move(-1)}>
              <ArrowUpIcon />
              Move up
            </MenuItem>
            <MenuItem disabled={index === layers.length - 1} onClick={() => move(1)}>
              <ArrowDownIcon />
              Move down
            </MenuItem>
            <MenuItem onClick={() => onSet(layers.filter((_, at) => at !== index))}>
              <MinusIcon />
              Remove
            </MenuItem>
          </MenuPopup>
        </Menu>
      </FieldBar>
    </InspectorRow>
  );
}

const describe = (fill: Fill): string => {
  switch (fill.kind) {
    case "solid":
      return fill.color;
    case "gradient": {
      // A gradient on the design's variables is told by them: "brand to page".
      const names = fill.gradient.stops.map((stop) => colorNames(stop.color)[0]);
      return names.every((name) => name !== undefined)
        ? names.join(" to ")
        : `${fill.gradient.stops.length} stops`;
    }
    case "mesh":
      return `${fill.points.length} points`;
    case "picture":
      return fillName(fill);
    case "other":
      return "As written";
  }
};

/** A layer's own editor: a gradient's stops, a mesh's points, a picture's file and fit. */
function FillEditor({
  hands,
  assets,
  fill,
  onSet,
}: {
  readonly hands: InspectorHands;
  readonly assets: ReadonlyArray<string>;
  readonly fill: Fill;
  readonly onSet: (fill: Fill, final: boolean) => void;
}) {
  const design = usePaint();
  const upload = useUpload();
  switch (fill.kind) {
    case "solid":
    case "gradient": {
      const gradient =
        fill.kind === "gradient"
          ? fill.gradient
          : {
              kind: "linear" as const,
              angle: 180,
              stops: [
                { color: fill.color, at: 0 },
                { color: fill.color, at: 100 },
              ],
            };
      const at = fill.kind === "gradient" ? fill.at : { x: 50, y: 50 };
      return (
        <div className="flex flex-col gap-3">
          <GradientEditor
            gradient={gradient}
            onSet={(next, final) => onSet({ kind: "gradient", gradient: next, at }, final)}
            swatches={hands.usedColors}
            tokens={hands.tokens}
          />
          {gradient.kind === "linear" ? null : (
            <div className="grid w-60 grid-cols-2 gap-1.5">
              {(["x", "y"] as const).map((axis) => (
                <ScrubField
                  key={axis}
                  label={axis.toUpperCase()}
                  name={`Centre ${axis}`}
                  onCommit={(value) =>
                    onSet(
                      {
                        kind: "gradient",
                        gradient,
                        at: { ...at, [axis]: Number.parseFloat(value) },
                      },
                      true,
                    )
                  }
                  unit="%"
                  value={`${Math.round(at[axis])}%`}
                />
              ))}
            </div>
          )}
        </div>
      );
    }
    case "mesh":
      return <MeshEditor fill={fill} hands={hands} onSet={onSet} />;
    case "picture":
      return (
        <div className="flex w-60 flex-col gap-2">
          <Menu>
            <MenuTrigger
              render={<Button className="justify-start" size="xs" variant="secondary" />}
            >
              {fillName(fill)}
            </MenuTrigger>
            <MenuPopup align="start">
              <MenuItem
                disabled={!design.upload}
                onClick={() => upload((file) => onSet({ ...fill, file }, true))}
              >
                <UploadIcon />
                Upload…
              </MenuItem>
              {assets.length > 0 ? <MenuSeparator /> : null}
              {assets.map((file) => (
                <MenuItem key={file} onClick={() => onSet({ ...fill, file }, true)}>
                  {file.replace(/^assets\//u, "")}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
          <Choices
            choices={FITS}
            name="How the picture fits"
            onChoose={(fit) => onSet({ ...fill, fit }, true)}
            value={fill.fit}
          />
          {fill.fit === "tile" ? (
            <ScrubField
              label="W"
              min={4}
              name="Tile width"
              onCommit={(value) => onSet({ ...fill, tile: Number.parseFloat(value) }, true)}
              value={`${fill.tile || 100}px`}
            />
          ) : null}
          {fill.fit === "crop" ? (
            <ScrubField
              label={<CropIcon />}
              max={800}
              min={100}
              name="Zoom inside its box"
              onCommit={(value) => onSet({ ...fill, zoom: Number.parseFloat(value) / 100 }, true)}
              onPreview={(value) =>
                value === null
                  ? hands.preview(null)
                  : onSet({ ...fill, zoom: Number.parseFloat(value) / 100 }, false)
              }
              unit="%"
              value={`${Math.round(fill.zoom * 100)}%`}
            />
          ) : null}
          {fill.fit === "crop" || fill.fit === "cover" ? (
            <Text variant="meta">Drag the picture's handle on the canvas to place it.</Text>
          ) : null}
        </div>
      );
    case "other":
      return null;
  }
}

/** How far a new point reaches, and where it stands: the middle, nudged off the last one. */
const NEW_POINT_REACH = 55;

/** A mesh's points: each one's colour (its swatch opens the picker), place and reach; add, remove. */
function MeshEditor({
  hands,
  fill,
  onSet,
}: {
  readonly hands: InspectorHands;
  readonly fill: Extract<Fill, { kind: "mesh" }>;
  readonly onSet: (fill: Fill, final: boolean) => void;
}) {
  const drawnIn = use(InspectorDrawnIn);
  const withPoint = (index: number, change: Partial<MeshPoint>): Fill => ({
    ...fill,
    points: fill.points.map((each, at) => (at === index ? { ...each, ...change } : each)),
  });
  const swatches = [
    variableSwatches(hands.tokens, drawnIn),
    { label: "In this design", colors: hands.usedColors.map((value) => ({ value })) },
  ];
  const last = fill.points.at(-1);
  return (
    <div className="flex w-72 flex-col gap-2">
      <Text variant="meta">
        Drag the points on the canvas; each point's colour fades out at its reach.
      </Text>
      {fill.points.map((point, index) => (
        <div className="grid grid-cols-[auto_1fr_1fr_1fr_auto] items-center gap-1.5" key={index}>
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  aria-label={`Point ${index + 1}, pick a colour`}
                  size="icon-xs"
                  variant="ghost"
                />
              }
            >
              <ColorSwatch value={point.color} />
            </PopoverTrigger>
            <PopoverPopup align="start" side="left" sideOffset={12}>
              <ColorPicker
                onValueChange={(color) => onSet(withPoint(index, { color }), false)}
                onValueCommit={(color) => onSet(withPoint(index, { color }), true)}
                swatches={swatches}
                value={point.color}
              />
            </PopoverPopup>
          </Popover>
          {(["x", "y", "reach"] as const).map((key) => (
            <ScrubField
              key={key}
              label={key === "reach" ? "R" : key.toUpperCase()}
              max={key === "reach" ? 150 : 100}
              min={0}
              name={`Point ${index + 1} ${key}`}
              onCommit={(value) =>
                onSet(withPoint(index, { [key]: Number.parseFloat(value) }), true)
              }
              onPreview={(value) =>
                value === null
                  ? hands.preview(null)
                  : onSet(withPoint(index, { [key]: Number.parseFloat(value) }), false)
              }
              unit="%"
              value={`${Math.round(point[key])}%`}
            />
          ))}
          <IconPress
            disabled={fill.points.length <= 2}
            icon={<MinusIcon />}
            name={`Remove point ${index + 1}`}
            onPress={() =>
              onSet({ ...fill, points: fill.points.filter((_, at) => at !== index) }, true)
            }
            reason="A mesh keeps two points at least"
          />
        </div>
      ))}
      <Button
        className="self-start"
        onClick={() =>
          onSet(
            {
              ...fill,
              points: [
                ...fill.points,
                {
                  x: last === undefined ? 50 : (last.x + 37) % 100,
                  y: last === undefined ? 50 : (last.y + 23) % 100,
                  color:
                    hands.usedColors[fill.points.length % Math.max(1, hands.usedColors.length)] ??
                    "#7b5cff",
                  reach: NEW_POINT_REACH,
                },
              ],
            },
            true,
          )
        }
        size="xs"
        variant="ghost"
      >
        <PlusIcon />
        Add a point
      </Button>
    </div>
  );
}
