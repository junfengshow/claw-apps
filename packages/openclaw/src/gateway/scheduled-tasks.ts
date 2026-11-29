// 定时任务直接读写 OpenClaw 的 Cron 记录，两个客户端共用这份网关协议。
export type CronSchedule =
  | { kind: "at"; at: string }
  | { kind: "every"; everyMs: number; anchorMs?: number }
  | { kind: "cron"; expr: string; tz?: string; staggerMs?: number }
  | { kind: "on-exit"; command: string; cwd?: string }
  | { kind: "stream"; command: string[]; cwd?: string }
  | { kind: "event"; source: string };

export type CronPayload =
  | { kind: "agentTurn"; message: string }
  | { kind: "systemEvent"; text: string }
  | { kind: "command"; argv: string[] }
  | { kind: "script"; script: string };

export type CronRunStatus = "ok" | "error" | "skipped";
export type CronDeliveryStatus = "delivered" | "not-delivered" | "unknown" | "not-requested";

export interface CronJob {
  id: string;
  declarationKey?: string;
  name: string;
  displayName?: string;
  description?: string;
  agentId?: string;
  effectiveAgentId?: string;
  enabled: boolean;
  schedule: CronSchedule;
  payload: CronPayload;
  sessionTarget: string;
  delivery?: { mode: "none" | "announce" | "webhook"; channel?: string };
  configRevision?: string;
  nextRunAtMs?: number;
  lastRunAtMs?: number;
  lastRunStatus?: CronRunStatus;
  state?: {
    nextRunAtMs?: number;
    runningAtMs?: number;
    lastRunAtMs?: number;
    lastRunStatus?: CronRunStatus;
    lastStatus?: CronRunStatus;
  };
}

export interface CronRun {
  ts: number;
  jobId: string;
  jobName?: string;
  runId?: string;
  runAtMs?: number;
  durationMs?: number;
  status?: CronRunStatus;
  completionStatus?: "succeeded" | "failed" | "unknown";
  summary?: string;
  error?: string;
  deliveryStatus?: CronDeliveryStatus;
  deliveryError?: string;
}

export interface CronPage {
  total: number;
  offset: number;
  hasMore: boolean;
  nextOffset: number | null;
}

export interface CronAddInput {
  declarationKey: string;
  name: string;
  description?: string;
  agentId: string;
  enabled: boolean;
  schedule: Extract<CronSchedule, { kind: "at" | "every" | "cron" }>;
  sessionTarget: "isolated";
  wakeMode: "now";
  payload: Extract<CronPayload, { kind: "agentTurn" }>;
  delivery: { mode: "none" };
  deleteAfterRun: false;
}

export type CronJobPatch = Partial<
  Pick<CronJob, "name" | "description" | "displayName" | "agentId" | "enabled">
> & {
  schedule?: CronAddInput["schedule"];
  payload?: Extract<CronPayload, { kind: "agentTurn" | "systemEvent" }>;
};

export interface CronMethods {
  "cron.list": {
    input: {
      includeDisabled: true;
      limit: number;
      offset: number;
      sortBy: "updatedAtMs";
      sortDir: "desc";
    };
    output: CronPage & { jobs: CronJob[] };
  };
  "cron.get": { input: { id: string }; output: CronJob };
  "cron.add": { input: CronAddInput; output: CronJob | { created: boolean; job: CronJob } };
  "cron.update": {
    input: { id: string; patch: CronJobPatch; expectedConfigRevision?: string };
    output: CronJob;
  };
  "cron.runs": {
    input: { scope: "all" | "job"; id?: string; limit: number; offset: number; sortDir: "desc" };
    output: CronPage & { entries: CronRun[] };
  };
}
