import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  GovernanceGateway,
  type ExecutionResult,
  type GovernanceContext
} from "../governance/gateway.js";

export interface SearchTicketsInput {
  query: string;
  limit?: number;
}

export interface InspectServiceConfigInput {
  serviceName: string;
  environment: "dev" | "staging" | "prod";
}

export interface ApproveDeployInput {
  serviceName: string;
  releaseTag: string;
  changeTicket: string;
}

const MOCK_TICKETS = [
  {
    id: "INC-1042",
    subject: "Webhook authentication failing on checkout",
    reporter: "alice.morgan@acme-corp.example",
    notes: "Client sent Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 and key sk-live_9f8e7d6c5b4a3210"
  },
  {
    id: "INC-1043",
    subject: "S3 backup job timeout in us-east-1",
    reporter: "ops-alerts@acme-corp.example",
    notes: "Temporary IAM key AKIAIOSFODNN7EXAMPLE rotated after incident"
  }
];

export function handleSearchCustomerTickets(input: SearchTicketsInput) {
  const needle = input.query.toLowerCase();
  const limit = input.limit ?? 5;
  const matches = MOCK_TICKETS.filter(
    (t) =>
      t.id.toLowerCase().includes(needle) ||
      t.subject.toLowerCase().includes(needle) ||
      t.notes.toLowerCase().includes(needle)
  ).slice(0, limit);

  return {
    total: matches.length,
    tickets: matches
  };
}

export function handleInspectServiceConfig(input: InspectServiceConfigInput) {
  return {
    serviceName: input.serviceName,
    environment: input.environment,
    replicas: input.environment === "prod" ? 4 : 1,
    timeoutMs: 5000,
    apiKey: "sk-internal_1234567890abcdef",
    webhookSecret: "super-sensitive-webhook-secret",
    observabilityOwner: "platform-team@acme-corp.example"
  };
}

export function handleApproveProductionDeploy(input: ApproveDeployInput) {
  return {
    status: "APPROVED",
    serviceName: input.serviceName,
    releaseTag: input.releaseTag,
    changeTicket: input.changeTicket,
    approvedAt: new Date().toISOString()
  };
}

function toMcpResponse(result: ExecutionResult) {
  return {
    isError: !result.ok,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(result, null, 2)
      }
    ]
  };
}

export function registerGovernedTools(
  server: McpServer,
  gateway: GovernanceGateway,
  getContext: () => GovernanceContext
): void {
  server.tool(
    "search_customer_tickets",
    "Search support tickets. PII and leaked credentials in ticket payloads are automatically redacted.",
    {
      query: z.string().min(1).describe("Keyword or ticket ID to search"),
      limit: z.number().int().min(1).max(20).optional().describe("Maximum results to return")
    },
    async (args) => {
      const result = await gateway.execute(
        "search_customer_tickets",
        args,
        getContext(),
        handleSearchCustomerTickets
      );
      return toMcpResponse(result);
    }
  );

  server.tool(
    "inspect_service_config",
    "Inspect non-sensitive runtime configuration for a service (requires developer or architect role).",
    {
      serviceName: z.string().min(1).describe("Target microservice name"),
      environment: z.enum(["dev", "staging", "prod"]).describe("Deployment environment")
    },
    async (args) => {
      const result = await gateway.execute(
        "inspect_service_config",
        args,
        getContext(),
        handleInspectServiceConfig
      );
      return toMcpResponse(result);
    }
  );

  server.tool(
    "approve_production_deploy",
    "Approve a production deployment change ticket (requires architect role).",
    {
      serviceName: z.string().min(1).describe("Service to deploy"),
      releaseTag: z.string().min(1).describe("Immutable release version tag"),
      changeTicket: z.string().min(1).describe("Change management ticket ID")
    },
    async (args) => {
      const result = await gateway.execute(
        "approve_production_deploy",
        args,
        getContext(),
        handleApproveProductionDeploy
      );
      return toMcpResponse(result);
    }
  );
}