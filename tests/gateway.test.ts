import { describe, expect, it, vi } from "vitest";
import type { AuditEvent } from "../src/governance/auditLogger.js";
import { createGovernedServer, resolveEnvContext, resolveRole } from "../src/server.js";
import {
  handleApproveProductionDeploy,
  handleInspectServiceConfig,
  handleSearchCustomerTickets
} from "../src/tools/registerTools.js";

function setupGateway(windowMs = 60_000) {
  const events: AuditEvent[] = [];
  const { gateway } = createGovernedServer({
    windowMs,
    auditSink: (line) => events.push(JSON.parse(line) as AuditEvent)
  });
  return { gateway, events };
}

describe("GovernanceGateway integration", () => {
  it("executes allowed tools, redacts PII/secrets from output, and logs ALLOWED", async () => {
    const { gateway, events } = setupGateway();

    const result = await gateway.execute(
      "search_customer_tickets",
      { query: "INC-104" },
      { principalId: "dev-1", role: "viewer", correlationId: "c-1" },
      handleSearchCustomerTickets
    );

    expect(result.ok).toBe(true);
    expect(result.outcome).toBe("ALLOWED");

    const serialized = JSON.stringify(result.data);
    expect(serialized).toContain("[REDACTED_EMAIL]");
    expect(serialized).toContain("[REDACTED_API_KEY]");
    expect(serialized).toContain("Bearer [REDACTED_TOKEN]");
    expect(serialized).toContain("[REDACTED_AWS_KEY]");
    expect(serialized).not.toContain("alice.morgan@acme-corp.example");

    expect(events).toHaveLength(1);
    expect(events[0].outcome).toBe("ALLOWED");
    expect(events[0].correlationId).toBe("c-1");
  });

  it("redacts sensitive config keys on inspect_service_config", async () => {
    const { gateway } = setupGateway();

    const result = await gateway.execute(
      "inspect_service_config",
      { serviceName: "orders", environment: "prod" },
      { principalId: "dev-2", role: "developer" },
      handleInspectServiceConfig
    );

    expect(result.ok).toBe(true);
    expect(result.data).toEqual({
      serviceName: "orders",
      environment: "prod",
      replicas: 4,
      timeoutMs: 5000,
      apiKey: "[REDACTED_FIELD]",
      webhookSecret: "[REDACTED_FIELD]",
      observabilityOwner: "[REDACTED_EMAIL]"
    });
  });

  it("blocks unauthorized roles before invoking the tool handler and logs DENIED", async () => {
    const { gateway, events } = setupGateway();
    const handlerSpy = vi.fn(handleApproveProductionDeploy);

    const result = await gateway.execute(
      "approve_production_deploy",
      { serviceName: "orders", releaseTag: "v2.0.0", changeTicket: "CHG-200" },
      { principalId: "dev-3", role: "developer" },
      handlerSpy
    );

    expect(result.ok).toBe(false);
    expect(result.outcome).toBe("DENIED");
    expect(handlerSpy).not.toHaveBeenCalled();
    expect(events[0].outcome).toBe("DENIED");
  });

  it("enforces rate limits per principal and tool and logs RATE_LIMITED", async () => {
    const { gateway, events } = setupGateway(60_000);
    const context = { principalId: "arch-1", role: "architect" as const };
    const input = { serviceName: "orders", releaseTag: "v2.0.1", changeTicket: "CHG-201" };

    for (let i = 0; i < 5; i++) {
      const okRes = await gateway.execute(
        "approve_production_deploy",
        input,
        context,
        handleApproveProductionDeploy
      );
      expect(okRes.ok).toBe(true);
    }

    const limited = await gateway.execute(
      "approve_production_deploy",
      input,
      context,
      handleApproveProductionDeploy
    );

    expect(limited.ok).toBe(false);
    expect(limited.outcome).toBe("RATE_LIMITED");
    expect(limited.retryAfterMs).toBeGreaterThan(0);
    expect(events.at(-1)?.outcome).toBe("RATE_LIMITED");
  });

  it("redacts sensitive data leaked in handler errors and logs ERROR", async () => {
    const { gateway, events } = setupGateway();

    const result = await gateway.execute(
      "search_customer_tickets",
      { query: "fail" },
      { principalId: "arch-2", role: "architect" },
      () => {
        throw new Error("Upstream failed for ops@acme-corp.example using sk-live_9f8e7d6c5b4a3210");
      }
    );

    expect(result.ok).toBe(false);
    expect(result.outcome).toBe("ERROR");
    expect(result.error).toContain("[REDACTED_EMAIL]");
    expect(result.error).toContain("[REDACTED_API_KEY]");
    expect(result.error).not.toContain("ops@acme-corp.example");
    expect(events[0].outcome).toBe("ERROR");
  });

  it("falls back safely to viewer role for missing or invalid env values", () => {
    expect(resolveRole("architect")).toBe("architect");
    expect(resolveRole("superadmin")).toBe("viewer");
    expect(resolveRole(undefined)).toBe("viewer");
    expect(resolveEnvContext({})).toEqual({ principalId: "anonymous", role: "viewer" });
  });
});