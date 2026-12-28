import { PlayIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../ui/button";
import { MateTourDialog } from "../zerops/MateTourDialog";

/**
 * The tour of Mate, offered under the composer of a person's first Mate until anyone writes to it
 * (`useFirstMateUnasked`). It stands below the composer and never moves it.
 */
export function TourHint() {
  const [touring, setTouring] = useState(false);
  return (
    <div className="flex justify-center transition-opacity duration-200 ease-out-strong starting:opacity-0 motion-reduce:transition-none">
      <Button onClick={() => setTouring(true)} size="sm" variant="ghost-aside">
        <PlayIcon aria-hidden="true" />
        New to Mate? Watch how it works · 3 min
      </Button>
      <MateTourDialog onOpenChange={setTouring} open={touring} />
    </div>
  );
}
