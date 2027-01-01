/**
 * A whole design's file (`Docs.mate`) brought into the new design its canvas shows, as one change:
 * every page where it stood, its pictures put in first so the pages name them as they are here.
 */
import {
  designFileKind,
  MANIFEST_FILE,
  photoOfFile,
  readManifest,
  writeManifest,
} from "@t3tools/shared/design/format";
import { namingFiles, unpackDesign } from "@t3tools/shared/design/io/mateFile";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";

import { screenBox, type DesignSessionStore } from "../designSession";
import { startingFrom } from "../photo/photoFolder.logic";

const FONT = /\.(?:woff2?|otf|ttf)$/iu;

/** True once it is in; throws where the file or a picture of it would not come. */
export async function bringMate(
  store: DesignSessionStore,
  file: File,
  howFar: (words: string) => void,
): Promise<boolean> {
  const s = () => store.getState();
  const whole = unpackDesign(new Uint8Array(await file.arrayBuffer()));
  // Its pictures first: the Mate gives each its name here, and the pages name them by it. A
  // photo's own folder comes after them and keeps its names, its editor finds its tiles by; its
  // states name the original they start from as it is called here.
  const names = new Map<string, string>();
  const all = whole.assets.size;
  const photos = [...whole.assets].filter(([at]) => photoOfFile(at) !== null);
  const pictures = [...whole.assets].filter(([at]) => photoOfFile(at) === null);
  for (const [at, bytes] of [...pictures, ...photos]) {
    howFar(`Putting in ${String(names.size + 1)} of ${countWords(all, "file")}`);
    if (photoOfFile(at) !== null) {
      await s().putPhotoFile(at, startingFrom(bytes, names));
      names.set(at, at);
      continue;
    }
    const held = new File([bytes as BlobPart], at.slice(at.lastIndexOf("/") + 1));
    names.set(at, FONT.test(at) ? (await s().putFont(held)).file : await s().putAsset(held));
  }
  const files = [...whole.texts].map(([at, text]) => ({
    file: at,
    apply: (current: string | null) => {
      const named = namingFiles(text, names);
      // The name it was given here: another design may have its own already.
      return at === MANIFEST_FILE
        ? writeManifest(named, { ...readManifest(named), name: readManifest(current).name })
        : named;
    },
    refused: "Someone changed the new design meanwhile: try again.",
  }));
  s().changeDesign({ files });
  // Refused, the canvas has said why.
  if ([...whole.texts.keys()].some((at) => !s().files.has(at))) return false;
  const screens = [...whole.texts.keys()].filter((at) => designFileKind(at) === "screen");
  // Shown whole, nothing chosen: no card or sheet comes over what just came.
  s().see(screens.flatMap((screen) => screenBox(s(), screen) ?? []));
  const parts = [...whole.texts.keys()].filter((at) => designFileKind(at) === "part").length;
  const came = [
    countWords(screens.length, "page"),
    ...(parts > 0 ? [countWords(parts, "component")] : []),
  ];
  const { stayed } = whole;
  s().say(
    `Brought in: ${listWords(came)}.${stayed > 0 ? ` ${countWords(stayed, "page")} of its app ${oneOrMany(stayed, "stays", "stay")} with its project.` : ""}`,
  );
  return true;
}
