import { useState } from "react";

/** The highest value seen for `key`: a bar never takes a step back, even when its input does. */
export function useForwardOnly(value: number, key: string): number {
  const [high, setHigh] = useState({ key, value });
  if (high.key !== key || value > high.value) {
    setHigh({ key, value });
    return value;
  }
  return high.value;
}
