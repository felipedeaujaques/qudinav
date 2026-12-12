/// <reference lib="webworker" />
import { route } from '../routing/route';
import type { RouteRequest } from './protocol';

self.onmessage = (e: MessageEvent<RouteRequest>) => {
  const res = route(e.data);
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(res);
};
