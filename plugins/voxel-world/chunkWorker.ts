/// <reference lib="webworker" />
// A background worker that makes and shapes chunks (see chunkJobs.ts).
import { workerMain } from "./chunkJobs";

const handle = workerMain((msg, transfer) => (self as unknown as Worker).postMessage(msg, transfer));
self.onmessage = (e: MessageEvent) => handle(e.data);
