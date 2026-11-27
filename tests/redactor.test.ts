import { describe, expect, it } from "vitest";
import { redactString, redactUnknown } from "../src/governance/redactor.js";

describe("redactor", () => {
  it("redacts emails, API keys, bearer tokens, and AWS keys from strings", () => {
    const input =
      "Contact alice.morgan@acme-corp.example with sk-live_9f8e7d6c5b4a3210, " +
      "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9, and AKIAIOSFODNN7EXAMPLE";

    const output = redactString(input);

    expect(output).toContain("[REDACTED_EMAIL]");
    expect(output).toContain("[REDACTED_API_KEY]");
    expect(output).toContain("Bearer [REDACTED_TOKEN]");
    expect(output).toContain("[REDACTED_AWS_KEY]");
    expect(output).not.toContain("alice.morgan@acme-corp.example");
    expect(output).not.toContain("sk-live_9f8e7d6c5b4a3210");
    expect(output).not.toContain("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
    expect(output).not.toContain("AKIAIOSFODNN7EXAMPLE");
  });

  it("recursively redacts sensitive object keys and nested values while preserving primitives", () => {
    const payload = {
      user: "ops@acme-corp.example",
      password: "my-password",
      apiKey: "plain-key",
      webhookSecret: "top-secret",
      Authorization: "Bearer supersecrettoken123456",
      nested: {
        accessToken: "abc123",
        notes: ["Notify admin@acme-corp.example", 42, true, null]
      }
    };

    expect(redactUnknown(payload)).toEqual({
      user: "[REDACTED_EMAIL]",
      password: "[REDACTED_FIELD]",
      apiKey: "[REDACTED_FIELD]",
      webhookSecret: "[REDACTED_FIELD]",
      Authorization: "[REDACTED_FIELD]",
      nested: {
        accessToken: "[REDACTED_FIELD]",
        notes: ["Notify [REDACTED_EMAIL]", 42, true, null]
      }
    });
  });
});