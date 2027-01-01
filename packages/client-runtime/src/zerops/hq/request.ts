import { HQ_WIRE_NUMBER } from "@t3tools/shared/hqWire";

export function hqRequest(init: RequestInit, wire: number = HQ_WIRE_NUMBER): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("X-HQ-Wire", String(wire));
  return { ...init, headers, redirect: "error" };
}
