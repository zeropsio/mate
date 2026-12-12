import { oneOrMany } from "@t3tools/shared/listWords";
import { clockWords } from "@t3tools/shared/dateWords";
import { useHourClock } from "../hooks/useHourClock";
import { useEffect, useRef } from "react";

import { type SlowRpcAckRequest, useSlowRpcAckRequests } from "../rpc/requestLatencyState";
import { toastManager } from "~/lib/toasts";
import { Text } from "~/components/ui/text";
import { List } from "~/components/ui/list";

function describeSlowRequests(requests: ReadonlyArray<SlowRpcAckRequest>): string {
  const count = requests.length;
  // Thresholds vary per method, so report the smallest one the batch has passed.
  const thresholdSeconds = Math.round(
    Math.min(...requests.map((request) => request.thresholdMs)) / 1000,
  );

  return `${count} request${oneOrMany(count, "", "s")} waiting longer than ${thresholdSeconds}s.`;
}

function SlowRequestDetails({ requests }: { requests: ReadonlyArray<SlowRpcAckRequest> }) {
  const clock = useHourClock();
  return (
    <Text render={<div />} variant="note">
      <List render={<ul />}>
        {requests.map((request) => (
          <li className="min-w-0 py-2.5 first:pt-0 last:pb-0" key={request.requestId}>
            <div className="wrap-break-word font-medium text-foreground">{request.tag}</div>
            <div className="mt-0.5 text-3xs opacity-75">
              Started {clockWords(request.startedAt, "timeSeconds", clock)}
            </div>
          </li>
        ))}
      </List>
    </Text>
  );
}

export function SlowRpcRequestToastCoordinator() {
  const slowRequests = useSlowRpcAckRequests();
  const toastIdRef = useRef<ReturnType<typeof toastManager.add> | null>(null);

  useEffect(() => {
    if (slowRequests.length === 0) {
      if (toastIdRef.current !== null) {
        toastManager.close(toastIdRef.current);
        toastIdRef.current = null;
      }
      return;
    }

    const nextToast = {
      data: {
        expandableContent: <SlowRequestDetails requests={slowRequests} />,
        expandableDescriptionTrigger: true,
        expandableLabels: { collapse: "Hide requests", expand: "Show requests" },
      },
      description: describeSlowRequests(slowRequests),
      timeout: 0,
      title: "Some requests are slow",
      type: "warning" as const,
    };

    if (toastIdRef.current === null) {
      toastIdRef.current = toastManager.add(nextToast);
    } else {
      toastManager.update(toastIdRef.current, nextToast);
    }
  }, [slowRequests]);

  useEffect(
    () => () => {
      if (toastIdRef.current !== null) {
        toastManager.close(toastIdRef.current);
      }
    },
    [],
  );

  return null;
}
