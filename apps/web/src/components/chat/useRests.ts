import { useEffect, useMemo, useRef, useState } from "react";

/** How long the pointer stands on a row before a press may follow: one crossing it on its way asks nothing. */
const REST_MS = 100;

export interface RestingPointer {
  readonly onPointerEnter: () => void;
  readonly onPointerLeave: () => void;
}

/** Whether the pointer came to rest on what `pointer` is given to; it stays so. */
export function useRests(): readonly [boolean, RestingPointer] {
  const [rested, setRested] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pointer = useMemo(
    () => ({
      onPointerEnter: () => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setRested(true), REST_MS);
      },
      onPointerLeave: () => clearTimeout(timer.current),
    }),
    [],
  );
  return [rested, pointer];
}
