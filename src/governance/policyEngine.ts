export type Role = "viewer" | "developer" | "architect";

export interface ToolPolicy {
  allowedRoles: Role[];
  maxPayloadBytes: number;
  rateLimitPerMinute: number;
}

export interface PolicyRequest {
  principalId: string;
  role: Role;
  toolName: string;
  payload: unknown;
}

export interface PolicyDecision {
  allowed: boolean;
  reason?: string;
}

const BLOCKED_INPUT_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /\.\.[/\\]/, // basic path traversal guard
  /;\s*(rm\s+-rf|drop\s+table)/i
];

export class PolicyEngine {
  constructor(private readonly policies: Record<string, ToolPolicy>) {}

  evaluate(request: PolicyRequest): PolicyDecision {
    const policy = this.policies[request.toolName];
    if (!policy) {
      return { allowed: false, reason: `No policy registered for tool "${request.toolName}".` };
    }

    if (!policy.allowedRoles.includes(request.role)) {
      return {
        allowed: false,
        reason: `Role "${request.role}" is not authorized to invoke "${request.toolName}".`
      };
    }

    const serialized = JSON.stringify(request.payload ?? {});
    const byteSize = Buffer.byteLength(serialized, "utf8");
    if (byteSize > policy.maxPayloadBytes) {
      return {
        allowed: false,
        reason: `Payload size (${byteSize} bytes) exceeds limit (${policy.maxPayloadBytes} bytes).`
      };
    }

    for (const pattern of BLOCKED_INPUT_PATTERNS) {
      if (pattern.test(serialized)) {
        return {
          allowed: false,
          reason: "Request blocked by input security guardrail."
        };
      }
    }

    return { allowed: true };
  }

  getPolicy(toolName: string): ToolPolicy | undefined {
    return this.policies[toolName];
  }
}