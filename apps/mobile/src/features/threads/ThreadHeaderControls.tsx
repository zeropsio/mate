import { EnvironmentId, type ProjectScript, ThreadId } from "@t3tools/contracts";
import { useNavigation } from "@react-navigation/native";
import { NativeHeaderToolbar } from "../../native/StackHeader";
import { useCallback, useMemo } from "react";
import {
  basename,
  getTerminalStatusLabel,
  projectScriptMenuIcon,
  projectScriptMenuLabel,
  type TerminalMenuSession,
} from "../terminal/terminalMenu";

type HeaderItem = Record<string, unknown>;
type HeaderItems = HeaderItem[];
type ThreadHeaderActionItems = {
  readonly terminal: HeaderItem;
  readonly files: HeaderItem;
  readonly review: HeaderItem;
};

type ThreadHeaderControlsProps = {
  readonly environmentId: EnvironmentId | string;
  readonly threadId: ThreadId | string;
  readonly onOpenFilesInspector?: () => void;
  readonly auxiliaryPaneControl?: {
    readonly accessibilityLabel: string;
    readonly onPress: () => void;
  };
  readonly canOpenTerminal: boolean;
  readonly canOpenFiles: boolean;
  readonly projectScripts: ReadonlyArray<ProjectScript>;
  readonly terminalSessions: ReadonlyArray<TerminalMenuSession>;
  readonly showActionControls?: boolean;
  readonly showDirectFileControl?: boolean;
  readonly onOpenTerminal: (terminalId?: string | null) => void;
  readonly onOpenNewTerminal: () => void;
  readonly onRunProjectScript: (script: ProjectScript) => Promise<void>;
};

function useThreadHeaderControlModel(props: ThreadHeaderControlsProps) {
  const navigation = useNavigation();
  const { environmentId, threadId, onOpenFilesInspector } = props;

  const openFiles = useCallback(() => {
    if (onOpenFilesInspector) {
      onOpenFilesInspector();
      return;
    }
    navigation.navigate("ThreadFiles", {
      environmentId: String(environmentId),
      threadId: String(threadId),
    });
  }, [environmentId, onOpenFilesInspector, navigation, threadId]);

  const openReview = useCallback(() => {
    navigation.navigate("ThreadReview", {
      environmentId: EnvironmentId.make(String(environmentId)),
      threadId: ThreadId.make(String(threadId)),
    });
  }, [environmentId, navigation, threadId]);

  return { openFiles, openReview };
}

function useThreadHeaderActionItems(props: ThreadHeaderControlsProps): ThreadHeaderActionItems {
  const model = useThreadHeaderControlModel(props);

  return useMemo(
    () => ({
      terminal: {
        accessibilityLabel: "Open terminal",
        disabled: !props.canOpenTerminal,
        icon: { name: "terminal", type: "sfSymbol" },
        identifier: "thread-right-terminal",
        label: "Terminal",
        menu: {
          items: [
            ...props.projectScripts.map((script) => ({
              description: script.command,
              icon: { name: projectScriptMenuIcon(script.icon), type: "sfSymbol" as const },
              label: projectScriptMenuLabel(script),
              onPress: () => void props.onRunProjectScript(script),
              type: "action" as const,
            })),
            ...(props.projectScripts.length === 0
              ? [
                  {
                    description: "This project has no saved scripts yet",
                    disabled: true,
                    icon: { name: "play", type: "sfSymbol" as const },
                    label: "No project scripts",
                    onPress: () => {},
                    type: "action" as const,
                  },
                ]
              : []),
            ...props.terminalSessions.map((session) => ({
              description: [
                getTerminalStatusLabel({
                  status: session.status,
                  hasRunningSubprocess: session.hasRunningSubprocess,
                }),
                basename(session.cwd),
              ]
                .filter(Boolean)
                .join(" · "),
              icon: { name: "terminal", type: "sfSymbol" as const },
              label: session.displayLabel,
              onPress: () => props.onOpenTerminal(session.terminalId),
              type: "action" as const,
            })),
            {
              description: "Start another shell for this thread",
              icon: { name: "plus", type: "sfSymbol" },
              label: "Open new terminal",
              onPress: props.onOpenNewTerminal,
              type: "action",
            },
          ],
          title: "Terminal",
        },
        sharesBackground: true,
        type: "menu",
        variant: "plain",
      },
      files: {
        accessibilityLabel: "Open files",
        disabled: !props.canOpenFiles,
        icon: { name: "folder", type: "sfSymbol" },
        identifier: "thread-right-files",
        label: "Files",
        onPress: model.openFiles,
        sharesBackground: true,
        type: "button",
        variant: "plain",
      },
      review: {
        accessibilityLabel: "Review changes",
        icon: { name: "text.bubble", type: "sfSymbol" },
        identifier: "thread-right-review",
        label: "Review",
        onPress: model.openReview,
        sharesBackground: true,
        type: "button",
        variant: "plain",
      },
    }),
    [
      model.openFiles,
      model.openReview,
      props.canOpenFiles,
      props.canOpenTerminal,
      props.onOpenNewTerminal,
      props.onOpenTerminal,
      props.onRunProjectScript,
      props.projectScripts,
      props.terminalSessions,
    ],
  );
}

// The header-item hooks keep their names from the git menu era: the raw-reads ledger counts them by name.
export function useThreadGitRightHeaderItems(props: ThreadHeaderControlsProps): HeaderItems {
  const actionItems = useThreadHeaderActionItems(props);
  return useMemo(
    () => [actionItems.review, actionItems.files, actionItems.terminal] as HeaderItems,
    [actionItems],
  );
}

export function useThreadGitCenterHeaderItems(props: ThreadHeaderControlsProps): HeaderItems {
  const actionItems = useThreadHeaderActionItems(props);
  return useMemo(
    () => [actionItems.files, actionItems.review, actionItems.terminal] as HeaderItems,
    [actionItems],
  );
}

export function ThreadHeaderControls(props: ThreadHeaderControlsProps) {
  const model = useThreadHeaderControlModel(props);
  const showActionControls = props.showActionControls ?? true;

  if (!showActionControls) {
    return null;
  }

  return (
    <NativeHeaderToolbar placement="right">
      {showActionControls && props.auxiliaryPaneControl ? (
        <NativeHeaderToolbar.Button
          accessibilityLabel={props.auxiliaryPaneControl.accessibilityLabel}
          icon="sidebar.right"
          onPress={props.auxiliaryPaneControl.onPress}
          separateBackground
        />
      ) : null}
      {showActionControls ? (
        <NativeHeaderToolbar.Menu
          accessibilityLabel="Open terminal"
          icon="terminal"
          disabled={!props.canOpenTerminal}
          separateBackground
        >
          {props.projectScripts.length > 0 ? (
            props.projectScripts.map((script) => (
              <NativeHeaderToolbar.MenuAction
                key={script.id}
                icon={projectScriptMenuIcon(script.icon)}
                onPress={() => void props.onRunProjectScript(script)}
                subtitle={script.command}
              >
                <NativeHeaderToolbar.Label>
                  {projectScriptMenuLabel(script)}
                </NativeHeaderToolbar.Label>
              </NativeHeaderToolbar.MenuAction>
            ))
          ) : (
            <NativeHeaderToolbar.MenuAction
              icon="play"
              disabled
              onPress={() => {}}
              subtitle="This project has no saved scripts yet"
            >
              <NativeHeaderToolbar.Label>No project scripts</NativeHeaderToolbar.Label>
            </NativeHeaderToolbar.MenuAction>
          )}
          {props.terminalSessions.map((session) => (
            <NativeHeaderToolbar.MenuAction
              key={session.terminalId}
              icon="terminal"
              onPress={() => props.onOpenTerminal(session.terminalId)}
              subtitle={[
                getTerminalStatusLabel({
                  status: session.status,
                  hasRunningSubprocess: session.hasRunningSubprocess,
                }),
                basename(session.cwd),
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              <NativeHeaderToolbar.Label>{session.displayLabel}</NativeHeaderToolbar.Label>
            </NativeHeaderToolbar.MenuAction>
          ))}
          <NativeHeaderToolbar.MenuAction
            icon="plus"
            onPress={props.onOpenNewTerminal}
            subtitle="Start another shell for this thread"
          >
            <NativeHeaderToolbar.Label>Open new terminal</NativeHeaderToolbar.Label>
          </NativeHeaderToolbar.MenuAction>
        </NativeHeaderToolbar.Menu>
      ) : null}
      {showActionControls && props.showDirectFileControl ? (
        <NativeHeaderToolbar.Button
          accessibilityLabel="Open files"
          disabled={!props.canOpenFiles}
          icon="folder"
          onPress={model.openFiles}
          separateBackground
        />
      ) : null}
      {showActionControls ? (
        <NativeHeaderToolbar.Button
          accessibilityLabel="Review changes"
          icon="text.bubble"
          onPress={model.openReview}
          separateBackground
        />
      ) : null}
    </NativeHeaderToolbar>
  );
}
