/**
 * The Zerops decisions shared by the chat header, overlay, and right panel.
 *
 * This is a pure projection, never a feed subscriber or panel controller:
 * ChatView reads the feeds and the consumers keep their own rendering and
 * command wiring.
 */
import { nameUnderApp } from "@t3tools/client-runtime/zerops";
import type { ZeropsTopologyView } from "@t3tools/client-runtime/zerops/topology";
import type { ScopedThreadRef } from "@t3tools/contracts";

interface ZeropsChatChrome {
  readonly threadRef: ScopedThreadRef | null;
  /**
   * Topology confirms the conversation's project. Until then its availability
   * is unknown in this tab.
   */
  readonly projectAvailability: "available" | "unknown";
  /**
   * The Zerops project's name, for the header and the draft headline. Read
   * from the topology whenever it has answered — a draft has an environment
   * before it has a thread, and "www" (the workspace folder) is not the
   * name of anything a person recognises.
   */
  readonly projectName: string | null;
}

export function resolveZeropsChatChrome(
  threadRef: ScopedThreadRef | null,
  input: {
    readonly topology: ZeropsTopologyView | undefined;
    /** The application its project belongs to, whose name its project's own name follows. */
    readonly appName?: string | undefined;
  },
): ZeropsChatChrome {
  const topologyProjectName = input.topology
    ? nameUnderApp(input.topology.project.name, input.appName)
    : undefined;
  return {
    threadRef,
    projectAvailability:
      threadRef !== null && input.topology !== undefined ? "available" : "unknown",
    projectName: topologyProjectName || null,
  };
}
