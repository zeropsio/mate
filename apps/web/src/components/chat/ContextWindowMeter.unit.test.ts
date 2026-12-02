import { expect, it } from "vite-plus/test";
import { composerContextArchive } from "~/design/composerTopHarness.fixtures";
import { contextWindowActions } from "./ContextWindowMeter.logic";

// witness: apps/web/src/components/chat/ContextWindowMeter.logic.ts | onCompact: usage ? onCompact : undefined → onCompact: usage ? onStartFresh : undefined
it("CW+1: Context offers archive without usage data and sends compaction and archive to their own actions when usage arrives.", () => {
  const onCompact = () => "compact";
  const onStartFresh = () => "archive";
  const input = { usage: composerContextArchive.activeContextWindow, onCompact, onStartFresh };

  expect(contextWindowActions({ ...input, usage: null, onStartFresh: undefined })).toBeNull();
  expect(contextWindowActions({ ...input, usage: null })).toEqual({
    onCompact: undefined,
    onStartFresh,
  });
  expect(contextWindowActions(input)).toEqual({ onCompact, onStartFresh });
});
