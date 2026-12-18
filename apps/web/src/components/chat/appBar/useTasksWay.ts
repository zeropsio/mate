/** Follows the list for the drawing over it: where the pointer is, what was pressed, what arrived. */
import type { MateTaskGroup } from "@t3tools/client-runtime/zerops/mateBar";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  wayArrived,
  wayShown,
  type WayFlight,
  type WayPoint,
  type WayPress,
  type WayShown,
} from "./tasksWay.logic";

/** How long an arrival is drawn before the drawing answers the pointer again. */
const FLIGHT_MS = 1_100;

export interface TasksWayFollow {
  readonly shown: WayShown;
  readonly onPoint: (key: string, on: boolean) => void;
  readonly onPressPoint: (key: string, on: boolean) => void;
  readonly onPending: (key: string, pending: boolean) => void;
}

export function useTasksWay(groups: ReadonlyArray<MateTaskGroup>): TasksWayFollow {
  const [point, setPoint] = useState<WayPoint>();
  const [presses, setPresses] = useState<ReadonlyMap<string, WayPress>>(new Map());
  const [flight, setFlight] = useState<WayFlight>();
  const [arrivals, setArrivals] = useState(0);
  const latest = useRef(groups);
  useLayoutEffect(() => {
    latest.current = groups;
  }, [groups]);

  const onPoint = useCallback((key: string, on: boolean) => {
    setPoint((now) =>
      on
        ? now?.key === key
          ? now
          : { key, at: Date.now(), press: false }
        : now?.key === key
          ? undefined
          : now,
    );
  }, []);
  const onPressPoint = useCallback((key: string, on: boolean) => {
    setPoint((now) =>
      now?.key === key ? { ...now, press: on } : on ? { key, at: Date.now(), press: true } : now,
    );
  }, []);
  const onPending = useCallback((key: string, pending: boolean) => {
    setPresses((now) => {
      const known = now.get(key);
      if ((known?.pending ?? false) === pending) return now;
      if (known !== undefined && !pending) return new Map(now).set(key, { ...known, pending });
      const act = latest.current.flatMap((group) => group.rows).find((row) => row.key === key)?.act;
      return act === undefined ? now : new Map(now).set(key, { act, at: Date.now(), pending });
    });
  }, []);

  const arrived = wayArrived(groups, presses);
  const last = arrived.at(-1);
  if (last !== undefined) {
    const keys = new Set(arrived.map(({ key }) => key));
    setPresses(new Map([...presses].filter(([key]) => !keys.has(key))));
    // The row left from under the pointer, which says nothing as it goes.
    if (point !== undefined && keys.has(point.key)) setPoint(undefined);
    setArrivals(arrivals + 1);
    setFlight({ id: arrivals + 1, route: last.route, fromHalf: point?.key === last.key });
  }

  useEffect(() => {
    if (flight === undefined) return;
    const timer = setTimeout(() => setFlight(undefined), FLIGHT_MS);
    return () => clearTimeout(timer);
  }, [flight]);

  const shown = useMemo(
    () => wayShown({ groups, point, presses, flight }),
    [flight, groups, point, presses],
  );
  return { shown, onPoint, onPressPoint, onPending };
}
