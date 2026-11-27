import type { ToolPolicy } from "../governance/policyEngine.js";

export const DEFAULT_TOOL_POLICIES: Record<string, ToolPolicy> = {
  search_customer_tickets: {
    allowedRoles: ["viewer", "developer", "architect"],
    maxPayloadBytes: 4096,
    rateLimitPerMinute: 30
  },
  inspect_service_config: {
    allowedRoles: ["developer", "architect"],
    maxPayloadBytes: 2048,
    rateLimitPerMinute: 15
  },
  approve_production_deploy: {
    allowedRoles: ["architect"],
    maxPayloadBytes: 2048,
    rateLimitPerMinute: 5
  }
};