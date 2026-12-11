import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { View } from "react-native";

import { RenderErrorBoundary, RenderFailureView } from "../../components/RenderErrorBoundary";

export type ThreadInspectorMode = "route" | "files";

function InspectorContentPane(props: {
  readonly children: ReactNode;
  readonly mounted: boolean;
  readonly resetKeys: readonly [string | null, string | null];
  readonly visible: boolean;
}) {
  if (!props.mounted) {
    return null;
  }

  return (
    <View
      accessibilityElementsHidden={!props.visible}
      focusable={props.visible}
      importantForAccessibility={props.visible ? "auto" : "no-hide-descendants"}
      pointerEvents={props.visible ? "auto" : "none"}
      style={{
        position: "absolute",
        inset: 0,
        opacity: props.visible ? 1 : 0,
        zIndex: props.visible ? 1 : 0,
      }}
    >
      <RenderErrorBoundary
        resetKeys={props.resetKeys}
        renderFallback={(fallback) => (
          <RenderFailureView {...fallback} title="The inspector couldn't be displayed" />
        )}
      >
        {props.children}
      </RenderErrorBoundary>
    </View>
  );
}

export function ThreadInspectorContentStack(props: {
  readonly Files: ComponentType;
  readonly mode: ThreadInspectorMode;
  readonly resetKeys: readonly [string | null, string | null];
  readonly Route?: ComponentType;
}) {
  const [mountedModes, setMountedModes] = useState<ReadonlySet<ThreadInspectorMode>>(
    () => new Set([props.mode]),
  );

  useEffect(() => {
    setMountedModes((current) => {
      if (current.has(props.mode)) {
        return current;
      }
      return new Set([...current, props.mode]);
    });
  }, [props.mode]);

  const Files = props.Files;
  const Route = props.Route;

  return (
    <View className="flex-1">
      <InspectorContentPane
        mounted={mountedModes.has("files") || props.mode === "files"}
        resetKeys={props.resetKeys}
        visible={props.mode === "files"}
      >
        <Files />
      </InspectorContentPane>
      {Route ? (
        <InspectorContentPane
          mounted={mountedModes.has("route") || props.mode === "route"}
          resetKeys={props.resetKeys}
          visible={props.mode === "route"}
        >
          <Route />
        </InspectorContentPane>
      ) : null}
    </View>
  );
}
