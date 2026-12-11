// @effect-diagnostics nodeBuiltinImport:off - immutable object publication uses identity-checked file descriptors.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import type { AssetRepresentation, ImageOccurrence, PageOccurrence } from "@t3tools/contracts";
import {
  ImageOccurrence as OccurrenceSchema,
  PageOccurrence as PageOccurrenceSchema,
  AssetRepresentation as RepresentationSchema,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { mediaMimeTypeFromExtension } from "@t3tools/shared/filePreview";
import type { Metadata } from "sharp";

/** sharp loads libvips (about 80 ms of CPU on a one-core Mate): first use pays it, not the server start. */
const loadSharp = () => import("sharp").then((module) => module.default);

const decodeOccurrence = Schema.decodeUnknownSync(OccurrenceSchema);
const decodePageOccurrence = Schema.decodeUnknownSync(PageOccurrenceSchema);
const decodeRepresentation = Schema.decodeUnknownSync(RepresentationSchema);
const digestOf = (bytes: Uint8Array) => NodeCrypto.createHash("sha256").update(bytes).digest("hex");
/** A page's object identity: its bytes as a page, never the same object as the same bytes as a picture. */
const pageDigestOf = (bytes: Uint8Array) =>
  NodeCrypto.createHash("sha256").update("mate-page\0").update(bytes).digest("hex");
const hasCode = (error: unknown, code: string) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;
export class ContentAssetError extends Error {
  readonly code:
    | "source-missing"
    | "source-changed"
    | "storage-full"
    | "object-missing"
    | "unsupported"
    | "persistence-failed"
    | "preview-unavailable";
  constructor(
    code:
      | "source-missing"
      | "source-changed"
      | "storage-full"
      | "object-missing"
      | "unsupported"
      | "persistence-failed"
      | "preview-unavailable",
  ) {
    super(code === "storage-full" ? "Storage full" : code);
    this.code = code;
  }
}
/** Only a concrete storage failure starts reclamation; no capacity timer or reserve policy. */
export function isStorageFull(error: unknown): boolean {
  let value = error;
  for (let depth = 0; depth < 8 && typeof value === "object" && value !== null; depth++) {
    if (
      ("code" in value && ["ENOSPC", "SQLITE_FULL"].includes(String(value.code))) ||
      ("errcode" in value && value.errcode === 13) ||
      ("name" in value && value.name === "SQLiteError" && "errno" in value && value.errno === 13)
    )
      return true;
    value = "cause" in value ? value.cause : undefined;
  }
  return false;
}
type Owner = Omit<ImageOccurrence, "id" | "original"> & { readonly mimeType?: string };
/**
 * An ownership record is named by what it states (this owner holds this content, or this refusal,
 * under this name), so stating it again is a read. The hand normalisation of old records derives
 * the same id from the same array: keep its fields and their order.
 */
const occurrenceIdOf = (owner: Owner, digestOrCode: string) => {
  const h = NodeCrypto.createHash("sha256")
    .update(
      JSON.stringify([
        owner.threadId,
        owner.projectId ?? null,
        owner.ownerId,
        owner.name,
        owner.provenance,
        digestOrCode,
      ]),
    )
    .digest("hex");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join(
    "-",
  );
};
/** The one kind of original besides a picture: a page an agent published. */
export const PAGE_MIME_TYPE = "text/html";
type StoredObject = AssetRepresentation & { readonly path: string };
const stores = new Map<string, ContentAssets>();
export const contentAssetsAt = (stateDir: string) => {
  const directory = NodePath.join(stateDir, "assets");
  let store = stores.get(directory);
  if (!store) {
    store = new ContentAssets(directory);
    stores.set(directory, store);
  }
  return store;
};

/** Originals are retained permanently; only their regenerable previews are reclaimable. */
export class ContentAssets {
  private mutation: Promise<void> = Promise.resolve();
  private ownership: Promise<Map<string, ImageOccurrence[]>> | undefined;
  private pageOwnership: Promise<Map<string, PageOccurrence[]>> | undefined;
  private previewOwnership: Promise<Map<string, Set<string>>> | undefined;
  private readonly backfilling = new Map<string, Promise<ImageOccurrence>>();
  private readonly encoding = new Map<string, Promise<AssetRepresentation>>();
  private publishingPreview: string | undefined;
  readonly directory: string;
  private readonly write: (file: string, bytes: Uint8Array) => Promise<void>;
  constructor(
    directory: string,
    write = (file: string, bytes: Uint8Array) => NodeFSP.writeFile(file, bytes, { flag: "wx" }),
  ) {
    this.directory = directory;
    this.write = write;
  }

  /** Preview publication and cleanup exclude each other, including internal pressure retries. */
  private async mutate<A>(run: () => Promise<A>): Promise<A> {
    const previous = this.mutation;
    const release = Promise.withResolvers<void>();
    this.mutation = release.promise;
    await previous;
    try {
      return await run();
    } finally {
      release.resolve();
    }
  }

  private async atomic(file: string, bytes: Uint8Array, previewLocked = false): Promise<void> {
    const staging = `${file}.pending-${NodeCrypto.randomUUID()}`;
    const attempt = async () => {
      await NodeFSP.mkdir(NodePath.dirname(file), { recursive: true });
      await this.write(staging, bytes);
      await NodeFSP.rename(staging, file);
    };
    try {
      try {
        await attempt();
      } catch (error) {
        if (!hasCode(error, "ENOSPC")) throw error;
        await NodeFSP.rm(staging, { force: true });
        if (previewLocked) await this.reclaimPreviewsUnlocked();
        else await this.reclaim();
        await attempt();
      }
    } catch (error) {
      throw new ContentAssetError(hasCode(error, "ENOSPC") ? "storage-full" : "persistence-failed");
    } finally {
      await NodeFSP.rm(staging, { force: true });
    }
  }

  /** Called only after a concrete write failure; originals are never scanned or removed. */
  async reclaim() {
    return this.mutate(() => this.reclaimPreviewsUnlocked());
  }

  private async reclaimPreviewsUnlocked() {
    const previews = NodePath.join(this.directory, "previews");
    await NodeFSP.rm(NodePath.join(previews, "recipes"), { force: true, recursive: true });
    for (const name of await NodeFSP.readdir(NodePath.join(previews, "objects")).catch(() => [])) {
      if (name.slice(0, 64) !== this.publishingPreview)
        await NodeFSP.rm(NodePath.join(previews, "objects", name), { force: true });
    }
    this.previewOwnership = undefined;
  }

  private async publish(
    bytes: Uint8Array,
    preview = false,
    mimeHint?: string,
  ): Promise<AssetRepresentation> {
    let info: Partial<Metadata> = {};
    try {
      info = await (await loadSharp())(bytes).metadata();
    } catch {
      if (preview || !mimeHint?.startsWith("image/")) throw new ContentAssetError("unsupported");
    }
    const mimeType =
      info.format === "jpeg"
        ? "image/jpeg"
        : info.format === "svg"
          ? "image/svg+xml"
          : info.format
            ? `image/${info.format}`
            : mimeHint!;
    const digest = digestOf(bytes);
    const prefix = preview ? "previews/objects" : "originals";
    const file = NodePath.join(this.directory, prefix, digest);
    const representation: AssetRepresentation = {
      digest,
      mimeType,
      sizeBytes: bytes.byteLength,
      ...(info.width === undefined ? {} : { width: info.width }),
      ...(info.height === undefined ? {} : { height: info.height }),
      relativeUrl: `/api/assets/objects/${digest}/${preview ? "preview" : "original"}`,
    };
    try {
      const { path: _path, ...retained } = await this.object(digest, preview);
      return retained;
    } catch {
      await this.atomic(file, bytes, preview);
      await NodeFSP.chmod(file, 0o444);
    }
    await this.atomic(`${file}.json`, Buffer.from(JSON.stringify(representation)), preview);
    return representation;
  }

  async ingestBytes(bytes: Uint8Array, owner: Owner): Promise<ImageOccurrence> {
    const id = occurrenceIdOf(owner, digestOf(bytes));
    // The same content shown again under the same owner and name is the same fact: read it, write nothing.
    const stored = await this.occurrence(id).catch(() => null);
    if (
      stored?.original.status === "ready" &&
      (await this.object(stored.original.digest).then(
        () => true,
        () => false,
      ))
    ) {
      await this.remember(stored);
      return stored;
    }
    let occurrence: ImageOccurrence;
    try {
      const { relativeUrl: _, ...original } = await this.publish(
        bytes,
        false,
        owner.mimeType ?? mediaMimeTypeFromExtension(NodePath.extname(owner.name)) ?? undefined,
      );
      occurrence = { ...owner, id, original: { status: "ready", ...original } };
    } catch (error) {
      // A refusal is its own fact, named by its code: `failure` records it once.
      return this.failure(
        owner,
        error instanceof ContentAssetError &&
          error.code !== "preview-unavailable" &&
          error.code !== "object-missing"
          ? error.code
          : "persistence-failed",
      );
    }
    try {
      await this.atomic(
        NodePath.join(this.directory, "occurrences", `${id}.json`),
        Buffer.from(JSON.stringify(occurrence)),
      );
    } catch (error) {
      // The caller gets the refusal, but must not claim it was durably recorded.
      return {
        ...owner,
        id,
        original: {
          status: "failed",
          code:
            error instanceof ContentAssetError && error.code === "storage-full"
              ? "storage-full"
              : "persistence-failed",
        },
      };
    }
    await this.remember(occurrence);
    return occurrence;
  }

  async failure(
    owner: Owner,
    code: Extract<ImageOccurrence["original"], { status: "failed" }>["code"],
  ): Promise<ImageOccurrence> {
    const occurrence: ImageOccurrence = {
      ...owner,
      id: occurrenceIdOf(owner, code),
      original: { status: "failed", code },
    };
    // The same refusal for the same owner and name is already recorded: read it, write nothing.
    const stored = await this.occurrence(occurrence.id).catch(() => null);
    if (stored?.original.status === "failed") return stored;
    try {
      await this.atomic(
        NodePath.join(this.directory, "occurrences", `${occurrence.id}.json`),
        Buffer.from(JSON.stringify(occurrence)),
      );
    } catch (error) {
      return {
        ...occurrence,
        original: {
          status: "failed",
          code:
            error instanceof ContentAssetError && error.code === "storage-full"
              ? "storage-full"
              : "persistence-failed",
        },
      };
    }
    return occurrence;
  }

  async ingestFile(source: string, owner: Owner): Promise<ImageOccurrence> {
    try {
      const canonical = await NodeFSP.realpath(source);
      const handle = await NodeFSP.open(
        canonical,
        NodeFS.constants.O_RDONLY | NodeFS.constants.O_NONBLOCK | NodeFS.constants.O_NOFOLLOW,
      );
      try {
        const before = await handle.stat({ bigint: true });
        if (!before.isFile()) throw new ContentAssetError("unsupported");
        const bytes = await handle.readFile();
        const after = await handle.stat({ bigint: true });
        const current = await NodeFSP.stat(canonical, { bigint: true });
        if (
          before.ino !== current.ino ||
          before.dev !== current.dev ||
          before.size !== after.size ||
          before.mtimeNs !== after.mtimeNs ||
          before.ctimeNs !== after.ctimeNs ||
          BigInt(bytes.byteLength) !== before.size
        )
          throw new ContentAssetError("source-changed");
        return await this.ingestBytes(bytes, owner);
      } finally {
        await handle.close();
      }
    } catch (error) {
      return this.failure(
        owner,
        hasCode(error, "ENOENT")
          ? "source-missing"
          : error instanceof ContentAssetError &&
              (error.code === "source-changed" || error.code === "unsupported")
            ? error.code
            : "persistence-failed",
      );
    }
  }

  async legacy(
    key: string | ReadonlyArray<unknown>,
    ingest: () => Promise<ImageOccurrence>,
  ): Promise<ImageOccurrence> {
    const identity = digestOf(Buffer.from(typeof key === "string" ? key : JSON.stringify(key)));
    const existing = this.backfilling.get(identity);
    if (existing) return existing;
    const binding = NodePath.join(this.directory, "backfills", `${identity}.json`);
    const work: Promise<ImageOccurrence> = (async (): Promise<ImageOccurrence> => {
      try {
        const value = JSON.parse(await NodeFSP.readFile(binding, "utf8")) as { id: string };
        return await this.occurrence(value.id);
      } catch {
        /* Backfill available legacy bytes once, never by pathname alone. */
      }
      const occurrence = await ingest();
      try {
        await this.atomic(binding, Buffer.from(JSON.stringify({ id: occurrence.id })));
      } catch (error) {
        return {
          ...occurrence,
          original: {
            status: "failed",
            code:
              error instanceof ContentAssetError && error.code === "storage-full"
                ? "storage-full"
                : "persistence-failed",
          },
        };
      }
      return occurrence;
    })();
    this.backfilling.set(identity, work);
    try {
      return await work;
    } finally {
      this.backfilling.delete(identity);
    }
  }

  async claim(occurrence: ImageOccurrence, owner: Owner): Promise<ImageOccurrence> {
    if (occurrence.original.status === "ready") await this.object(occurrence.original.digest);
    const claimed: ImageOccurrence = {
      ...owner,
      id: NodeCrypto.randomUUID(),
      original: occurrence.original,
    };
    await this.atomic(
      NodePath.join(this.directory, "occurrences", `${claimed.id}.json`),
      Buffer.from(JSON.stringify(claimed)),
    );
    await this.remember(claimed);
    return claimed;
  }

  /** Explicit cancellation releases the pending upload root; committed occurrence roots remain. */
  async releaseUpload(attachmentId: string): Promise<void> {
    const key = digestOf(Buffer.from(JSON.stringify(["upload", attachmentId])));
    const binding = NodePath.join(this.directory, "backfills", `${key}.json`);
    try {
      const value = JSON.parse(await NodeFSP.readFile(binding, "utf8")) as { id: string };
      const occurrence = await this.occurrence(value.id);
      if (occurrence.threadId !== "pending" || occurrence.ownerId !== attachmentId) return;
      await NodeFSP.rm(binding, { force: true });
      await NodeFSP.rm(NodePath.join(this.directory, "occurrences", `${occurrence.id}.json`), {
        force: true,
      });
      this.ownership = undefined;
    } catch {
      /* An absent pending root needs no release. */
    }
  }

  async upload(attachmentId: string, file: string, owner: Owner): Promise<ImageOccurrence> {
    return this.legacy(JSON.stringify(["upload", attachmentId]), () =>
      this.ingestFile(file, owner),
    );
  }

  /**
   * A page an agent published, kept as its bytes came and never read as a picture, even one that
   * opens with an SVG. It is kept apart from the pictures: its object's identity says it is a page
   * (`pageDigestOf`), and its occurrence lives in `pages/`, an index a build that reads only
   * pictures never opens. Kept once per `key`: the same call told again keeps nothing twice.
   */
  async ingestPage(
    key: ReadonlyArray<unknown>,
    bytes: Uint8Array,
    owner: Omit<PageOccurrence, "id" | "original" | "provenance">,
  ): Promise<PageOccurrence> {
    const binding = NodePath.join(
      this.directory,
      "pages",
      "bindings",
      `${digestOf(Buffer.from(JSON.stringify(key)))}.json`,
    );
    const bound = await NodeFSP.readFile(binding, "utf8")
      .then((text) => this.pageOccurrence((JSON.parse(text) as { id: string }).id))
      .catch(() => null);
    if (bound !== null) return bound;
    const digest = pageDigestOf(bytes);
    const file = NodePath.join(this.directory, "originals", digest);
    const exists = await this.object(digest).then(
      (object) => object.mimeType === PAGE_MIME_TYPE,
      () => false,
    );
    if (!exists) {
      await this.atomic(file, bytes);
      await NodeFSP.chmod(file, 0o444);
      const representation: AssetRepresentation = {
        digest,
        mimeType: PAGE_MIME_TYPE,
        sizeBytes: bytes.byteLength,
        relativeUrl: `/api/assets/objects/${digest}/original`,
      };
      await this.atomic(`${file}.json`, Buffer.from(JSON.stringify(representation)));
    }
    const occurrence: PageOccurrence = {
      ...owner,
      id: NodeCrypto.randomUUID(),
      provenance: "capture",
      original: { status: "ready", digest, mimeType: PAGE_MIME_TYPE, sizeBytes: bytes.byteLength },
    };
    await this.atomic(
      NodePath.join(this.directory, "pages", `${occurrence.id}.json`),
      Buffer.from(JSON.stringify(occurrence)),
    );
    await this.atomic(binding, Buffer.from(JSON.stringify({ id: occurrence.id })));
    if (this.pageOwnership) {
      const owners = await this.pageOwnership.catch(() => null);
      owners?.set(digest, [...(owners.get(digest) ?? []), occurrence]);
    }
    return occurrence;
  }

  async pageOccurrence(id: string): Promise<PageOccurrence> {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new ContentAssetError("object-missing");
    try {
      return decodePageOccurrence(
        JSON.parse(
          await NodeFSP.readFile(NodePath.join(this.directory, "pages", `${id}.json`), "utf8"),
        ),
      );
    } catch {
      throw new ContentAssetError("object-missing");
    }
  }

  /** The pages whose object is `digest`: who may read it. */
  async pageOwners(digest: string): Promise<ReadonlyArray<PageOccurrence>> {
    this.pageOwnership ??= (async () => {
      const owners = new Map<string, PageOccurrence[]>();
      const files = await NodeFSP.readdir(NodePath.join(this.directory, "pages")).catch(() => []);
      for (const file of files.filter((name) => name.endsWith(".json"))) {
        const page = await this.pageOccurrence(file.slice(0, -5)).catch(() => null);
        if (page === null) continue;
        owners.set(page.original.digest, [...(owners.get(page.original.digest) ?? []), page]);
      }
      return owners;
    })().catch((error) => {
      this.pageOwnership = undefined;
      throw error;
    });
    return (await this.pageOwnership).get(digest) ?? [];
  }

  async occurrence(id: string): Promise<ImageOccurrence> {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new ContentAssetError("object-missing");
    try {
      return decodeOccurrence(
        JSON.parse(
          await NodeFSP.readFile(
            NodePath.join(this.directory, "occurrences", `${id}.json`),
            "utf8",
          ),
        ),
      );
    } catch {
      throw new ContentAssetError("object-missing");
    }
  }

  async object(digest: string, preview = false): Promise<StoredObject> {
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new ContentAssetError("object-missing");
    const file = NodePath.join(this.directory, preview ? "previews/objects" : "originals", digest);
    try {
      const value = decodeRepresentation(
        JSON.parse(await NodeFSP.readFile(`${file}.json`, "utf8")),
      );
      const stat = await NodeFSP.stat(file);
      if (!stat.isFile() || stat.size !== value.sizeBytes || value.digest !== digest)
        throw new ContentAssetError("object-missing");
      return { ...value, path: file };
    } catch {
      throw new ContentAssetError("object-missing");
    }
  }

  private async remember(occurrence: ImageOccurrence): Promise<void> {
    if (!this.ownership || occurrence.original.status !== "ready") return;
    const owners = await this.ownership.catch(() => null);
    if (owners === null) return;
    const values = owners.get(occurrence.original.digest) ?? [];
    if (!values.some((value) => value.id === occurrence.id)) values.push(occurrence);
    owners.set(occurrence.original.digest, values);
  }

  async owners(digest: string, preview = false): Promise<ReadonlyArray<ImageOccurrence>> {
    // Derived indexes are built once after restart and updated at publication, never one scan per image GET.
    this.ownership ??= (async () => {
      const owners = new Map<string, ImageOccurrence[]>();
      // A store that never kept a picture has no index yet: no picture has readers.
      const files = await NodeFSP.readdir(NodePath.join(this.directory, "occurrences")).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return [];
          throw error;
        },
      );
      for (const file of files.filter((name) => name.endsWith(".json"))) {
        // Each on its own: one occurrence this build cannot read never hides every other.
        const occurrence = await this.occurrence(file.slice(0, -5)).catch(() => null);
        if (occurrence === null || occurrence.original.status !== "ready") continue;
        const values = owners.get(occurrence.original.digest) ?? [];
        values.push(occurrence);
        owners.set(occurrence.original.digest, values);
      }
      return owners;
    })().catch((error) => {
      this.ownership = undefined;
      throw error;
    });
    const owners = await this.ownership;
    if (!preview) return owners.get(digest) ?? [];
    this.previewOwnership ??= (async () => {
      const index = new Map<string, Set<string>>();
      const files = await NodeFSP.readdir(NodePath.join(this.directory, "previews/recipes")).catch(
        () => [],
      );
      for (const file of files.filter((name) => name.endsWith(".json"))) {
        const value = JSON.parse(
          await NodeFSP.readFile(NodePath.join(this.directory, "previews/recipes", file), "utf8"),
        ) as { original: string; representation: AssetRepresentation };
        const originals = index.get(value.representation.digest) ?? new Set<string>();
        originals.add(value.original);
        index.set(value.representation.digest, originals);
      }
      return index;
    })().catch((error) => {
      this.previewOwnership = undefined;
      throw error;
    });
    const index = await this.previewOwnership;
    return [...(index.get(digest) ?? [])].flatMap((original) => owners.get(original) ?? []);
  }

  async preview(id: string, width: number, height: number): Promise<AssetRepresentation> {
    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 1 ||
      height < 1 ||
      width > 8192 ||
      height > 8192
    )
      throw new ContentAssetError("unsupported");
    const occurrence = await this.occurrence(id);
    if (occurrence.original.status !== "ready")
      throw new ContentAssetError(occurrence.original.code);
    const original = await this.object(occurrence.original.digest);
    if (!original.width || !original.height) throw new ContentAssetError("preview-unavailable");
    const scale = Math.min(width / original.width, height / original.height, 1);
    const w = Math.max(1, Math.round(original.width * scale));
    const h = Math.max(1, Math.round(original.height * scale));
    const key = `${original.digest}-${w}-${h}-lossless-v1`;
    const existing = this.encoding.get(key);
    if (existing) return existing;
    const run = (async () => {
      const recipe = NodePath.join(this.directory, "previews/recipes", `${key}.json`);
      // Reuse a nearby larger lossless representation rather than encoding resize noise.
      const recipes = await NodeFSP.readdir(NodePath.dirname(recipe)).catch(() => []);
      for (const name of recipes.filter(
        (name) => name.startsWith(`${original.digest}-`) && name.endsWith(".json"),
      )) {
        try {
          const candidate = JSON.parse(
            await NodeFSP.readFile(NodePath.join(NodePath.dirname(recipe), name), "utf8"),
          ) as { representation: AssetRepresentation };
          const value = decodeRepresentation(candidate.representation);
          if (
            value.width &&
            value.height &&
            value.width >= w &&
            value.height >= h &&
            value.width <= Math.ceil(w * 1.1) &&
            value.height <= Math.ceil(h * 1.1)
          ) {
            await this.object(value.digest, true);
            return value;
          }
        } catch {
          /* Reclaimed or interrupted previews are regenerable. */
        }
      }
      try {
        const cached = JSON.parse(await NodeFSP.readFile(recipe, "utf8")) as {
          representation: AssetRepresentation;
        };
        await this.object(cached.representation.digest, true);
        return decodeRepresentation(cached.representation);
      } catch {
        /* A disposable representation can be regenerated. */
      }
      try {
        const sharp = await loadSharp();
        const resized = sharp(original.path).resize(w, h, {
          fit: "inside",
          withoutEnlargement: true,
        });
        const png = await resized.clone().png().toBuffer();
        const webp = await resized
          .clone()
          .webp({ lossless: true })
          .toBuffer()
          .catch(() => null);
        const bytes = webp !== null && webp.byteLength < png.byteLength ? webp : png;
        const digest = digestOf(bytes);
        return await this.mutate(async () => {
          this.publishingPreview = digest;
          try {
            const representation = await this.publish(bytes, true);
            await this.atomic(
              recipe,
              Buffer.from(JSON.stringify({ original: original.digest, representation })),
              true,
            );
            if (this.previewOwnership) {
              const index = await this.previewOwnership.catch(() => null);
              if (index) {
                const originals = index.get(representation.digest) ?? new Set<string>();
                originals.add(original.digest);
                index.set(representation.digest, originals);
              }
            }
            return representation;
          } finally {
            this.publishingPreview = undefined;
          }
        });
      } catch (error) {
        throw error instanceof ContentAssetError
          ? error
          : new ContentAssetError("preview-unavailable");
      }
    })();
    this.encoding.set(key, run);
    try {
      return await run;
    } finally {
      this.encoding.delete(key);
    }
  }
}
