import { describe, expect, it } from "vitest";
import { AuditLogger, type AuditEvent } from "../src/governance/auditLogger.js";

describe("AuditLogger", () => {
  it("writes structured JSON lines and redacts sensitive fields in payloadPreview", () => {
    const lines: string[] = [];
    const logger = new AuditLogger((line) => lines.push(line));

    logger.record({
      timestamp: "2026-11-27T12:00:00.000Z",
      correlationId: "corr-123",
      principalId: "andres",
      role: "architect",
      toolName: "search_customer_tickets",
      outcome: "ALLOWED",
      latencyMs: 12,
      payloadPreview: {
        query: "contact alice@acme-corp.example",
        apiKey: "sk-live_1234567890abcdef"
      }
    });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]) as AuditEvent;
    expect(parsed.correlationId).toBe("corr-123");
    expect(parsed.outcome).toBe("ALLOWED");
    expect(parsed.payloadPreview).toEqual({
      query: "contact [REDACTED_EMAIL]",
      apiKey: "[REDACTED_FIELD]"
    });
  });

  it("omits payloadPreview when undefined", () => {
    const lines: string[] = [];
    const logger = new AuditLogger((line) => lines.push(line));

    logger.record({
      timestamp: "2026-11-27T12:00:00.000Z",
      correlationId: "corr-456",
      principalId: "andres",
      role: "viewer",
      toolName: "approve_production_deploy",
      outcome: "DENIED",
      latencyMs: 1,
      reason: "Unauthorized"
    });

    const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
    expect("payloadPreview" in parsed).toBe(false);
  });
});