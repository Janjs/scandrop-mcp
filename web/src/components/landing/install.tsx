"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PATH = "/absolute/path/to/scandrop-mcp";
const RUN = `uv run --project ${PATH} python -m scandrop.main`;
const JSON_CONFIG = `{
  "mcpServers": {
    "scandrop": {
      "command": "uv",
      "args": ["run", "--project", "${PATH}", "python", "-m", "scandrop.main"]
    }
  }
}`;

const CLIENTS = [
  { name: "Claude Desktop", hint: "Add this to claude_desktop_config.json, then restart the app.", code: JSON_CONFIG },
  { name: "Claude Code", hint: "Run this in your terminal.", code: `claude mcp add scandrop -- ${RUN}` },
  { name: "Codex", hint: "Run this in your terminal.", code: `codex mcp add scandrop -- ${RUN}` },
  { name: "Cursor", hint: "Add this to ~/.cursor/mcp.json.", code: JSON_CONFIG },
  { name: "Other", hint: "Any client that runs local MCP servers over stdio can start it with this command.", code: RUN }
];

function Code({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="relative rounded-md border bg-muted">
      <pre className="mr-12 overflow-x-auto p-4 font-mono text-[0.8125rem] leading-6">{children}</pre>
      <Button
        size="icon-sm"
        variant="ghost"
        className="absolute right-2 top-2 bg-muted"
        aria-label={copied ? "Copied" : "Copy"}
        onClick={() => {
          navigator.clipboard.writeText(children).then(() => setCopied(true), () => undefined);
        }}
      >
        {copied ? <Check className="h-4 w-4 text-brand" /> : <Copy className="h-4 w-4" />}
      </Button>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="grid gap-3 border-t p-6 first:border-t-0 md:grid-cols-[13.75rem_minmax(0,1fr)] md:gap-8 md:p-10">
      <h3 className="font-medium">
        <span className="mr-3 tabular-nums text-muted-foreground">{n}</span>
        {title}
      </h3>
      <div className="min-w-0 space-y-3">{children}</div>
    </li>
  );
}

export function Install() {
  return (
    <ol>
      <Step n={1} title="Get Scandrop">
        <p className="text-sm text-muted-foreground">
          You need{" "}
          <a className="underline underline-offset-2" href="https://docs.astral.sh/uv/">uv</a>.
        </p>
        <Code>{`git clone https://github.com/Janjs/scandrop-mcp.git\ncd scandrop-mcp\nuv sync --python 3.12`}</Code>
      </Step>
      <Step n={2} title="Connect your client">
        <Tabs defaultValue={CLIENTS[0].name}>
          <TabsList className="h-auto flex-wrap justify-start">
            {CLIENTS.map((client) => (
              <TabsTrigger key={client.name} value={client.name} className="data-[state=active]:bg-card">{client.name}</TabsTrigger>
            ))}
          </TabsList>
          {CLIENTS.map((client) => (
            <TabsContent key={client.name} value={client.name} className="mt-3 space-y-3">
              <p className="text-sm text-muted-foreground">{client.hint}</p>
              <Code>{client.code}</Code>
            </TabsContent>
          ))}
        </Tabs>
      </Step>
      <Step n={3} title="Ask about your room">
        <p className="text-sm text-muted-foreground">Point it at a .glb or .gltf scan. Apps like Polycam export one from your phone.</p>
        <Code>Onboard /path/to/my-room.glb. Where can I fit a bookshelf?</Code>
      </Step>
    </ol>
  );
}
