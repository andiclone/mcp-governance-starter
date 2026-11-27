import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AuditLogger, type AuditSink } from "./governance/auditLogger.js";
import {
  GovernanceGateway,
  type GovernanceContext
} from "./governance/gateway.js";
import { PolicyEngine, type Role, type ToolPolicy } from "./governance/policyEngine.js";
import { SlidingWindowRateLimiter } from "./governance/rateLimiter.js";
import { DEFAULT_TOOL_POLICIES } from "./tools/policies.js";
import { registerGovernedTools } from "./tools/registerTools.js";

const VALID_ROLES = new Set<Role>(["viewer", "developer", "architect"]);

export function resolveRole(rawRole: string | undefined): Role {
  if (rawRole && VALID_ROLES.has(rawRole as Role)) {
    return rawRole as Role;
  }
  return "viewer";
}

export function resolveEnvContext(
  env: NodeJS.ProcessEnv = process.env
): GovernanceContext {
  return {
    principalId: env.MCP_PRINCIPAL_ID?.trim() || "anonymous",
    role: resolveRole(env.MCP_ROLE?.trim().toLowerCase())
  };
}

export interface CreateServerOptions {
  policies?: Record<string, ToolPolicy>;
  auditSink?: AuditSink;
  windowMs?: number;
  getContext?: () => GovernanceContext;
}

export function createGovernedServer(options: CreateServerOptions = {}) {
  const policyEngine = new PolicyEngine(options.policies ?? DEFAULT_TOOL_POLICIES);
  const rateLimiter = new SlidingWindowRateLimiter();
  const auditLogger = new AuditLogger(options.auditSink);
  const gateway = new GovernanceGateway({
    policyEngine,
    rateLimiter,
    auditLogger,
    windowMs: options.windowMs
  });

  const server = new McpServer({
    name: "mcp-governance-starter",
    version: "1.0.0"
  });

  const getContext = options.getContext ?? (() => resolveEnvContext());
  registerGovernedTools(server, gateway, getContext);

  return {
    server,
    gateway,
    policyEngine,
    rateLimiter,
    auditLogger
  };
}