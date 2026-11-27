import { randomUUID } from "node:crypto";
import { AuditLogger, type AuditEvent } from "./auditLogger.js";
import { PolicyEngine, type Role } from "./policyEngine.js";
import { SlidingWindowRateLimiter } from "./rateLimiter.js";
import { redactString, redactUnknown } from "./redactor.js";

export interface GovernanceContext {
  principalId: string;
  role: Role;
  correlationId?: string;
}

export interface ExecutionResult {
  ok: boolean;
  correlationId: string;
  outcome: AuditEvent["outcome"];
  data?: unknown;
  error?: string;
  retryAfterMs?: number;
}

export interface GovernanceGatewayOptions {
  policyEngine: PolicyEngine;
  rateLimiter: SlidingWindowRateLimiter;
  auditLogger: AuditLogger;
  windowMs?: number;
}

export class GovernanceGateway {
  private readonly policyEngine: PolicyEngine;
  private readonly rateLimiter: SlidingWindowRateLimiter;
  private readonly auditLogger: AuditLogger;
  private readonly windowMs: number;

  constructor(options: GovernanceGatewayOptions) {
    this.policyEngine = options.policyEngine;
    this.rateLimiter = options.rateLimiter;
    this.auditLogger = options.auditLogger;
    this.windowMs = options.windowMs ?? 60_000;
  }

  async execute<TInput, TOutput>(
    toolName: string,
    input: TInput,
    context: GovernanceContext,
    handler: (input: TInput) => Promise<TOutput> | TOutput
  ): Promise<ExecutionResult> {
    const startedAt = Date.now();
    const correlationId = context.correlationId ?? randomUUID();

    const decision = this.policyEngine.evaluate({
      principalId: context.principalId,
      role: context.role,
      toolName,
      payload: input
    });

    if (!decision.allowed) {
      const reason = decision.reason ?? "Denied by policy.";
      this.auditLogger.record({
        timestamp: new Date().toISOString(),
        correlationId,
        principalId: context.principalId,
        role: context.role,
        toolName,
        outcome: "DENIED",
        latencyMs: Date.now() - startedAt,
        reason,
        payloadPreview: input
      });
      return { ok: false, correlationId, outcome: "DENIED", error: reason };
    }

    const policy = this.policyEngine.getPolicy(toolName);
    if (!policy) {
      const reason = `No policy registered for tool "${toolName}".`;
      this.auditLogger.record({
        timestamp: new Date().toISOString(),
        correlationId,
        principalId: context.principalId,
        role: context.role,
        toolName,
        outcome: "DENIED",
        latencyMs: Date.now() - startedAt,
        reason,
        payloadPreview: input
      });
      return { ok: false, correlationId, outcome: "DENIED", error: reason };
    }

    const rateKey = `${context.principalId}:${toolName}`;
    const rate = this.rateLimiter.check(
      rateKey,
      policy.rateLimitPerMinute,
      this.windowMs
    );

    if (!rate.allowed) {
      const reason = `Rate limit exceeded for "${toolName}". Retry in ${rate.retryAfterMs}ms.`;
      this.auditLogger.record({
        timestamp: new Date().toISOString(),
        correlationId,
        principalId: context.principalId,
        role: context.role,
        toolName,
        outcome: "RATE_LIMITED",
        latencyMs: Date.now() - startedAt,
        reason,
        payloadPreview: input
      });
      return {
        ok: false,
        correlationId,
        outcome: "RATE_LIMITED",
        error: reason,
        retryAfterMs: rate.retryAfterMs
      };
    }

    try {
      const rawOutput = await handler(input);
      const safeOutput = redactUnknown(rawOutput);

      this.auditLogger.record({
        timestamp: new Date().toISOString(),
        correlationId,
        principalId: context.principalId,
        role: context.role,
        toolName,
        outcome: "ALLOWED",
        latencyMs: Date.now() - startedAt,
        payloadPreview: input
      });

      return {
        ok: true,
        correlationId,
        outcome: "ALLOWED",
        data: safeOutput
      };
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : "Unexpected tool error.";
      const safeMessage = redactString(rawMessage);

      this.auditLogger.record({
        timestamp: new Date().toISOString(),
        correlationId,
        principalId: context.principalId,
        role: context.role,
        toolName,
        outcome: "ERROR",
        latencyMs: Date.now() - startedAt,
        reason: safeMessage,
        payloadPreview: input
      });

      return {
        ok: false,
        correlationId,
        outcome: "ERROR",
        error: safeMessage
      };
    }
  }
}