import type { ToolId } from "./job";

export type DownloadStatus = "waiting" | "analyzing" | "downloading" | "processing" | "ready"
  | "completed" | "handed-off" | "failed" | "canceled";

export type DownloadJob = {
  id: string;
  filename: string;
  source: string;
  size?: number;
  received?: number;
  bytesPerSecond?: number;
  progress?: number;
  status: DownloadStatus;
  activity?: string;
  error?: string;
  createdAt: number;
  canCancel: boolean;
  canRetry: boolean;
  processingId?: string;
  tool?: ToolId;
  staged?: boolean;
};

export function trackDownloadProgress(update: (change: Partial<DownloadJob>) => void, now = () => performance.now()) {
  let previousTime: number | undefined;
  let sampleTime: number | undefined;
  let sampleBytes = 0;
  let speed: number | undefined;
  return (received: number, size?: number) => {
    const time = now();
    if (sampleTime === undefined) {
      sampleTime = time;
      sampleBytes = received;
    } else if (time - sampleTime >= 500) {
      speed = received > sampleBytes ? (received - sampleBytes) * 1_000 / (time - sampleTime) : undefined;
      sampleTime = time;
      sampleBytes = received;
    }
    if (previousTime !== undefined && time - previousTime < 120 && received !== size) return;
    previousTime = time;
    update({
      status: "downloading", activity: undefined, received, size,
      progress: size ? Math.min(99, Math.floor(received / size * 100)) : undefined,
      bytesPerSecond: speed,
    });
  };
}

