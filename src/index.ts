import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createGovernedServer, resolveEnvContext } from "./server.js";

async function main(): Promise<void> {
  const context = resolveEnvContext();
  const { server } = createGovernedServer({ getContext: () => context });
  const transport = new StdioServerTransport();

  await server.connect(transport);
  process.stderr.write(
    `[mcp-governance-starter] Running over stdio (principal=${context.principalId}, role=${context.role})\n`
  );
}

main().catch((err) => {
  const message = err instanceof Error ? err.stack ?? err.message : String(err);
  process.stderr.write(`[mcp-governance-starter] Fatal startup error: ${message}\n`);
  process.exitCode = 1;
});