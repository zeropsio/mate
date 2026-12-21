/**
 * The Adobe Express tab in the right panel at the owner's size: 1786 wide, the menu at 435, the
 * panel at its default 540. The real `ExpressPanel` against Adobe's real SDK; the conversation
 * column shows what "Add to message" handed the composer. `?theme=dark` for dark.
 *
 * Served by the dev server at `/design-express.html`; needs `VITE_ADOBE_EXPRESS_CLIENT_ID` and the
 * page's origin among the key's allowed domains.
 */
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import { ExpressPanel } from "~/components/express/ExpressPanel";
import { HarnessVisit } from "./panel-frame.fixtures";
import "../index.css";

function Harness() {
  const [attached, setAttached] = useState<ReadonlyArray<{ name: string; url: string }>>([]);
  return (
    <div className="flex h-screen bg-background text-foreground">
      <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: 435 }} />
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-6" data-harness-composer>
        <p className="text-muted-foreground text-body">In the message ({attached.length}):</p>
        {attached.map((file) => (
          <figure className="flex flex-col gap-1" key={file.url}>
            <img
              alt={file.name}
              className="max-h-60 self-start rounded-card border"
              src={file.url}
            />
            <figcaption className="text-muted-foreground text-caption">{file.name}</figcaption>
          </figure>
        ))}
      </div>
      <HarnessVisit mate="Juno" visit="express" width={540}>
        <ExpressPanel
          environmentId={null}
          history={[]}
          mate="Juno"
          onAnswer={(files) =>
            setAttached((current) => [
              ...current,
              ...files.map((file) => ({ name: file.name, url: URL.createObjectURL(file) })),
            ])
          }
          threadId={null}
          onAttach={(files) =>
            setAttached((current) => [
              ...current,
              ...files.map((file) => ({ name: file.name, url: URL.createObjectURL(file) })),
            ])
          }
        />
      </HarnessVisit>
    </div>
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
