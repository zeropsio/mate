import { HQ_WIRE_NUMBER } from "@t3tools/shared/hqWire";

export function hqRequest(init: RequestInit): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("X-HQ-Wire", String(HQ_WIRE_NUMBER));
  return { ...init, headers, redirect: "error" };
}
