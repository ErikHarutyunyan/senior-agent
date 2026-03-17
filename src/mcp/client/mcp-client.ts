import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { join } from "path";
import { existsSync } from "fs";

export interface MCPTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export class MCPClient {
  private client: Client;
  private transport!: StdioClientTransport;
  private connected = false;

  constructor() {
    this.client = new Client({ name: "recruiting-agent", version: "1.0.0" });
  }

  async connect(serverScriptPath: string): Promise<void> {
    // Local tsx binary (Windows-ում .cmd extension պետք է)
    const ext = process.platform === "win32" ? ".cmd" : "";
    const localTsx = join(process.cwd(), "node_modules", ".bin", `tsx${ext}`);
    const command = existsSync(localTsx) ? localTsx : `tsx${ext}`;

    // StdioClientTransport ինքը spawn է անում — ձեռով spawn պետք չէ
    this.transport = new StdioClientTransport({
      command,
      args: [serverScriptPath],
      env: { ...process.env },
    });

    this.transport.onerror = (error) => {
      console.error("[MCP Client] Transport error:", error);
    };

    await this.client.connect(this.transport);
    this.connected = true;

    console.log("[MCP Client] Connected to recruiting server");
  }

  async listTools(): Promise<MCPTool[]> {
    if (!this.connected) throw new Error("Not connected");

    const result = await this.client.listTools();

    return result.tools.map((t) => ({
      name: t.name,
      description: t.description ?? "",
      inputSchema: t.inputSchema as Record<string, unknown>,
    }));
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    if (!this.connected) throw new Error("Not connected");

    const result = await this.client.callTool({ name, arguments: args });

    if (result.content && Array.isArray(result.content)) {
      return result.content
        .filter((c) => c.type === "text")
        .map((c) => (c as { type: "text"; text: string }).text)
        .join("\n");
    }

    return JSON.stringify(result);
  }

  async disconnect(): Promise<void> {
    await this.client.close();
    this.connected = false;
  }
}
