import { redactUnknown } from "./redactor.js";

export interface AuditEvent {
  timestamp: string;
  correlationId: string;
  principalId: string;
  role: string;
  toolName: string;
  outcome: "ALLOWED" | "DENIED" | "RATE_LIMITED" | "ERROR";
  latencyMs: number;
  reason?: string;
  payloadPreview?: unknown;
}

export type AuditSink = (line: string) => void;

export class AuditLogger {
  private readonly sink: AuditSink;

  constructor(sink: AuditSink = (line) => process.stderr.write(`${line}\n`)) {
    this.sink = sink;
  }

  record(event: AuditEvent): void {
    const safeEvent: AuditEvent = {
      ...event,
      payloadPreview: event.payloadPreview !== undefined
        ? redactUnknown(event.payloadPreview)
        : undefined
    };
    this.sink(JSON.stringify(safeEvent));
  }
}