import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import {
  attachmentUploadBlockReason,
  uploadsSendRetries,
  type AttachmentUploadState,
} from "./attachmentUploadState.ts";

const active = EnvironmentId.make("env-rye");
const other = EnvironmentId.make("env-wheat");
const ready = (environmentId: EnvironmentId, attachmentId: string): AttachmentUploadState => ({
  status: "ready",
  environmentId,
  attachmentId,
});

const waits = (
  uploadsByImageId: Readonly<Record<string, AttachmentUploadState>>,
  fileIds: ReadonlyArray<string> = [],
) =>
  attachmentUploadBlockReason({
    imageIds: ["photo"],
    fileIds,
    uploadsByImageId,
    environmentId: active,
  }) !== null;

// witness: apps/web/src/lib/attachmentUploadState.ts | } else if (upload?.status !== "ready" || upload.environmentId !== input.environmentId) { → } else if (upload?.status !== "ready") {
it("WL2: A message waits while any of its attachments is missing, uploading or failed, and an upload to another environment than the active one is not accepted", () => {
  expect(waits({ photo: ready(active, "a-1"), notes: ready(active, "a-2") }, ["notes"])).toBe(
    false,
  );

  expect(waits({ photo: ready(active, "a-1") }, ["notes"])).toBe(true);
  expect(
    waits(
      {
        photo: ready(active, "a-1"),
        notes: { status: "uploading", environmentId: active, progress: 0.5 },
      },
      ["notes"],
    ),
  ).toBe(true);
  expect(
    waits({ photo: { status: "failed", environmentId: active, reason: "Upload failed" } }),
  ).toBe(true);
  expect(waits({ photo: ready(other, "a-1") })).toBe(true);
});

const failed = (reason: string, lasting = false): AttachmentUploadState => ({
  status: "failed",
  environmentId: active,
  reason,
  ...(lasting ? { lasting: true as const } : {}),
});
const sendRetries = (uploadsByImageId: Readonly<Record<string, AttachmentUploadState>>) =>
  uploadsSendRetries({
    ids: ["photo", "photo~original", "notes"],
    uploadsByImageId,
    environmentId: active,
  });

// witness: apps/web/src/lib/attachmentUploadState.ts |     if (upload.lasting) return null; →     if (upload.lasting) continue;
it("WL-SENDRETRY: Send over an upload that failed for a passing reason (no connection, a mint that did not start, a dropped request) tries each failed one of the message's own again and waits, while one another try cannot mend (the Mate's disk full) leaves the send refused; breaks: a picture that failed once never sends until the person finds its small retry button", () => {
  expect(
    sendRetries({
      photo: failed("Not connected"),
      "photo~original": ready(active, "a-1"),
      notes: failed("Upload could not start"),
      elsewhere: failed("Upload failed"),
    }),
  ).toEqual(["photo", "notes"]);
  expect(sendRetries({ photo: ready(active, "a-1"), notes: ready(active, "a-2") })).toEqual([]);
  expect(
    sendRetries({ photo: failed("Not connected"), notes: failed("Storage full", true) }),
  ).toBeNull();
  expect(
    sendRetries({ photo: { status: "failed", environmentId: other, reason: "Not connected" } }),
  ).toEqual([]);
});
