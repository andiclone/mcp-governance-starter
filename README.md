# MCP Governance Starter

[![CI](https://github.com/andiclone/mcp-governance-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/andiclone/mcp-governance-starter/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![MCP SDK](https://img.shields.io/badge/MCP-Model%20Context%20Protocol-111111)

An enterprise-ready TypeScript starter for building **Model Context Protocol (MCP)** servers with a built-in governance gateway: **RBAC policy enforcement**, **input security guardrails**, **sliding-window rate limiting**, **recursive PII/secret redaction**, and **structured NDJSON audit logging**.

## Why this exists

Exposing internal APIs and operational tools to AI agents via MCP introduces governance risks—privilege escalation, prompt injection payloads, credential leaks in tool outputs, and runaway tool calls. This starter wraps every MCP tool behind a single `GovernanceGateway` so security controls are enforced consistently at the server boundary rather than left to the model.

## Architecture

```mermaid
flowchart LR
    C["MCP Client / Agent"] --> S["MCP Server (stdio)"]
    S --> G["GovernanceGateway"]
    G --> P["1. PolicyEngine\n(RBAC, payload cap, guardrails)"]
    P -- Denied --> A["AuditLogger (stderr NDJSON)"]
    P -- Allowed --> R["2. SlidingWindowRateLimiter\n(per principal + tool)"]
    R -- Throttled --> A
    R -- Allowed --> T["3. Tool Handler"]
    T --> D["4. Redactor\n(PII, API keys, tokens, secret fields)"]
    D --> A
    D --> S
```

> **Stdio transport safety:** All structured audit events are written to `stderr` so `stdout` stays clean for MCP JSON-RPC frames.

## Governance Controls

| Layer | Module | Responsibility |
| --- | --- | --- |
| **Policy & RBAC** | `src/governance/policyEngine.ts` | Default-deny tool allowlist, role checks (`viewer`, `developer`, `architect`), UTF-8 payload byte limits, and input guardrails (prompt injection, path traversal, destructive shell/SQL patterns). |
| **Rate Limiting** | `src/governance/rateLimiter.ts` | In-memory sliding-window throttling keyed by `principalId:toolName`, returning exact `remaining` quota and `retryAfterMs`. |
| **Redaction** | `src/governance/redactor.ts` | Masks emails, API keys (`sk-`, `pk-`, `ghp-`, `xoxb-`), Bearer tokens, AWS access keys (`AKIA...`), and sensitive object keys (`password`, `secret`, `token`, `apiKey`, `authorization`) in tool outputs, error messages, and audit previews. |
| **Audit Logging** | `src/governance/auditLogger.ts` | Emits structured NDJSON events with `timestamp`, `correlationId`, `principalId`, `role`, `toolName`, `outcome`, and `latencyMs`. |
| **Orchestration** | `src/governance/gateway.ts` | Enforces the full execution pipeline and derives caller identity from server-side context (`MCP_PRINCIPAL_ID`, `MCP_ROLE`) so clients cannot self-escalate roles. |

## Built-in Demo Tools & Policies

| Tool | Allowed Roles | Max Payload | Rate Limit | Demonstrates |
| --- | --- | --- | --- | --- |
| `search_customer_tickets` | `viewer`, `developer`, `architect` | 4,096 B | 30 / min | Automatic redaction of leaked emails, Bearer tokens, API keys, and AWS keys in text payloads. |
| `inspect_service_config` | `developer`, `architect` | 2,048 B | 15 / min | Role enforcement plus key-based redaction (`apiKey`, `webhookSecret`) in structured JSON responses. |
| `approve_production_deploy` | `architect` | 2,048 B | 5 / min | High-privilege RBAC protection and strict sliding-window rate limiting. |

## Project Structure

```text
.
├── .github/workflows/ci.yml      # GitHub Actions CI: typecheck, test, build, audit
├── src/
│   ├── governance/
│   │   ├── auditLogger.ts        # Redacted NDJSON audit logger (stderr)
│   │   ├── gateway.ts            # Unified governance execution pipeline
│   │   ├── policyEngine.ts       # RBAC, payload size limits, input guardrails
│   │   ├── rateLimiter.ts        # Sliding-window rate limiter
│   │   └── redactor.ts           # Regex + recursive object-key redactor
│   ├── tools/
│   │   ├── policies.ts           # Declarative per-tool policies
│   │   └── registerTools.ts      # Zod-validated MCP tools wrapped with GovernanceGateway
│   ├── server.ts                 # Server factory & env context resolver
│   └── index.ts                  # Stdio entrypoint
└── tests/                        # Vitest unit & gateway integration suite
```

## Quick Start

### Prerequisites
* Node.js `>= 20.0.0`

### Install & Verify

```bash
git clone [https://github.com/andiclone/mcp-governance-starter.git](https://github.com/andiclone/mcp-governance-starter.git)
cd mcp-governance-starter

npm install
npm run typecheck
npm test
npm run build
```

### Run Locally (stdio)

Caller identity is resolved from environment variables (defaults to `principalId="anonymous"`, `role="viewer"` if unset or invalid):

```bash
MCP_PRINCIPAL_ID=andres MCP_ROLE=architect npm start
```

Or run the compiled build directly:

```bash
MCP_PRINCIPAL_ID=andres MCP_ROLE=developer node dist/index.js
```

### Example MCP Client Configuration

```json
{
  "mcpServers": {
    "mcp-governance-starter": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-governance-starter/dist/index.js"],
      "env": {
        "MCP_PRINCIPAL_ID": "andres",
        "MCP_ROLE": "developer"
      }
    }
  }
}
```

## Sample Audit Log Output

Every tool call—whether allowed, denied, throttled, or errored—writes a single redacted NDJSON line to `stderr`:

```json
{"timestamp":"2026-11-27T18:00:00.000Z","correlationId":"b8f4c1a2-7c2d-4c8a-9b1e-0a1b2c3d4e5f","principalId":"andres","role":"developer","toolName":"approve_production_deploy","outcome":"DENIED","latencyMs":1,"reason":"Role \"developer\" is not authorized to invoke \"approve_production_deploy\".","payloadPreview":{"serviceName":"orders","releaseTag":"v2.0.0","changeTicket":"CHG-200"}}
```

## Adding a New Governed Tool

1. Add a policy entry (`allowedRoles`, `maxPayloadBytes`, `rateLimitPerMinute`) in `src/tools/policies.ts`.
2. Define the Zod schema and handler in `src/tools/registerTools.ts`, wrapping execution through `gateway.execute(...)`.
3. Add unit/integration test cases in `tests/` and run `npm test`.

## Production Hardening Roadmap

This repository is intentionally self-contained with zero external infrastructure dependencies. For multi-replica production deployments, consider:
* Backing `SlidingWindowRateLimiter` with Redis for distributed quotas.
* Replacing `resolveEnvContext()` with verified OAuth/OIDC JWT claims over Streamable HTTP transport.
* Forwarding `AuditLogger` output to a SIEM / OpenTelemetry collector.