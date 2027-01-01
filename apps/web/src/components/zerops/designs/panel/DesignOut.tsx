/**
 * A design out of its project: copied to another project of the person's, where it opens as they
 * land, or downloaded as a file that any project of any account brings in (New design, From a
 * file). Both are the one file (`mateFile`); the design itself stays as it is.
 */
import { MANIFEST_FILE, neighbourPath, readManifest } from "@t3tools/shared/design/format";
import { failureWords } from "@t3tools/shared/failureWords";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { MateFace } from "~/components/zerops/primitives";
import { noticeDoor } from "~/lib/notices";
import { useRightPanelStore } from "~/rightPanelStore";
import { useDesignsRead } from "~/zerops/designs/useDesign";
import { useProjectsWithMate } from "~/zerops/fixMates";
import { useOpenMate } from "~/zerops/useOpenMate";

import { download } from "../io/download";
import { makeMateFile, useHandedDesign } from "../io/mateFile";

interface DesignOutProps {
  /** The Mate its files are read from. */
  readonly environmentId: NonNullable<Parameters<typeof useDesignsRead>[0]>;
  readonly path: string;
  readonly name: string;
  readonly onClose: () => void;
}

type Outcome = { readonly file: File } | { readonly why: string };

/**
 * Makes the design's file once for each thing asked of it (`asked`, by its identity), as soon as
 * its Mate has told the design whole, and the library it stands on: a press before that waits.
 */
function useMateFile(
  props: DesignOutProps,
  asked: object | null,
  done: (outcome: Outcome) => void,
): void {
  const { environmentId, path, name } = props;
  const [own] = useDesignsRead(
    environmentId,
    useMemo(() => [path], [path]),
  );
  const manifest = own?.files.get(MANIFEST_FILE)?.text ?? null;
  const library = useMemo(() => readManifest(manifest).library, [manifest]);
  const [its] = useDesignsRead(
    environmentId,
    useMemo(() => (library === null ? [] : [neighbourPath(path, library)]), [library, path]),
  );
  const whole =
    own !== undefined && own.files.size > 0 && (library === null || its?.reading === false);
  const made = useRef<object | null>(null);
  // Cancelled meanwhile: nothing opens under the person, nothing is saved.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const tell = (outcome: Outcome) => {
    if (!gone.current) done(outcome);
  };
  const make = useEffectEvent(() => {
    if (own === undefined || made.current === asked) return;
    made.current = asked;
    void makeMateFile(name, own, its === undefined || its.files.size === 0 ? null : its).then(
      (file) => tell({ file }),
      (error: unknown) => tell({ why: failureWords(error, `${name} could not be read whole.`) }),
    );
  });
  useEffect(() => {
    if (asked !== null && whole) make();
  }, [asked, whole]);
}

export function CopyDesignDialog(
  props: DesignOutProps & {
    /** The project it is in: never one it is copied to. */
    readonly groupId: string | undefined;
  },
) {
  const { groupId, name, onClose } = props;
  const all = useProjectsWithMate();
  const projects = all?.filter((project) => project.groupId !== groupId) ?? null;
  const openMate = useOpenMate();
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLocaleLowerCase();
  // The one pressed: a project's id, or the download; and what its file is for.
  const [going, setGoing] = useState<{
    readonly to: string;
    readonly take: (file: File) => void;
  } | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const go = (to: string, take: (file: File) => void) => {
    if (going !== null) return;
    setRefusal(null);
    setGoing({ to, take });
  };
  useMateFile(props, going, (outcome) => {
    setGoing(null);
    if ("why" in outcome) return setRefusal(outcome.why);
    onClose();
    going?.take(outcome.file);
  });
  const none = projects !== null && projects.length === 0;
  const searched = (projects?.length ?? 0) >= SEARCHED_FROM;
  const shown = (projects ?? []).filter(({ name: called }) =>
    called.toLocaleLowerCase().includes(wanted),
  );
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{`Copy ${name} to another project`}</DialogTitle>
          <DialogDescription>
            {none
              ? "You have no Mate in another project here. Download it, and bring the file in where you have one: New design, From a file."
              : "It opens there as a design of its own; this one stays. For another account or organization, download it and bring the file in there: New design, From a file."}
          </DialogDescription>
        </DialogHeader>
        {none ? null : (
          <DialogPanel>
            {projects === null ? (
              <Loading count={2} label="Your projects" shape="rows" />
            ) : (
              <div className="flex flex-col gap-2">
                {!searched ? null : (
                  <Input
                    aria-label="Search projects"
                    autoFocus
                    onChange={(event) => setQuery(event.currentTarget.value)}
                    placeholder="Search projects…"
                    type="search"
                    value={query}
                  />
                )}
                {/* One height while it is searched: the dialog never moves under the typing. */}
                <div
                  className={`-mx-3 flex flex-col overflow-y-auto ${searched ? "h-80" : "max-h-80"}`}
                >
                  {shown.map((project) => (
                    <Row
                      aria-busy={going?.to === project.groupId || undefined}
                      aria-disabled={going !== null || undefined}
                      control={going?.to === project.groupId ? <Spinner /> : undefined}
                      key={project.groupId}
                      lead={
                        <MateFace
                          shape={project.mate.shape}
                          size={20}
                          state="idle"
                          tint={project.mate.tint}
                        />
                      }
                      meta={project.mate.name}
                      onPress={() =>
                        go(project.groupId, (file) =>
                          openMate({ projectId: project.mateProjectId }, (conversation) => {
                            useHandedDesign.getState().hand(conversation.environmentId, file);
                            const panel = useRightPanelStore.getState();
                            panel.addDesign(conversation);
                            panel.startDesign(conversation, null);
                          }),
                        )
                      }
                      pressable
                      size="sm"
                      title={project.name}
                    />
                  ))}
                  {shown.length === 0 ? (
                    <Text
                      className="px-3"
                      variant="description"
                    >{`No project is called “${query.trim()}”.`}</Text>
                  ) : null}
                </div>
              </div>
            )}
            {refusal === null ? null : <Failure cause={refusal} />}
          </DialogPanel>
        )}
        <DialogFooter variant="bare">
          <Button onClick={onClose} variant="secondary">
            Cancel
          </Button>
          <Button
            aria-busy={going?.to === DOWNLOAD || undefined}
            disabled={going !== null}
            onClick={() => go(DOWNLOAD, (file) => download(file, file.name))}
            variant={none ? "primary" : "secondary"}
          >
            {going?.to === DOWNLOAD ? <Spinner /> : null}
            Download
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

const DOWNLOAD = "download";
/** From this many projects on, the list is searched. */
const SEARCHED_FROM = 8;

/** The design downloaded from a press in a menu, which has no place of its own to say how it went. */
export function DownloadDesign(props: DesignOutProps) {
  const { name, onClose } = props;
  const [asked] = useState(() => ({
    notice: noticeDoor.add({ type: "loading", title: `Packing ${name}` }),
  }));
  useMateFile(props, asked, (outcome) => {
    if ("file" in outcome) download(outcome.file, outcome.file.name);
    noticeDoor.update(
      asked.notice,
      "file" in outcome
        ? { type: "success", title: `Downloaded ${outcome.file.name}` }
        : { type: "error", title: outcome.why },
    );
    onClose();
  });
  return null;
}
