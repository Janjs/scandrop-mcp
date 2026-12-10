"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const URL = "https://scandrop.janjs.dev/mcp";
const PACKAGE = "git+https://github.com/Janjs/scandrop-mcp";
const INSTALL = `uv tool install --python 3.12 ${PACKAGE}`;

const json = (server: object) => JSON.stringify({ mcpServers: { scandrop: server } }, null, 2);
const LOCAL_JSON = json({ command: "uvx", args: ["--python", "3.12", "--from", PACKAGE, "scandrop-mcp"] });

const OPTIONS = [
  {
    name: "Local",
    about: "Your scans stay on your disk.",
    clients: [
      { name: "Claude Code", hint: "Run this in your terminal.", code: `${INSTALL} && claude mcp add scandrop -- scandrop-mcp` },
      { name: "Claude Desktop", hint: "Add this to claude_desktop_config.json, then restart the app. The first start takes a minute to download everything.", code: LOCAL_JSON },
      { name: "Codex", hint: "Run this in your terminal.", code: `${INSTALL} && codex mcp add scandrop -- scandrop-mcp` },
      { name: "Cursor", hint: "Add this to ~/.cursor/mcp.json. The first start takes a minute to download everything.", code: LOCAL_JSON },
      { name: "Other", hint: "Run the first line once. Then any client that runs local MCP servers over stdio can start it with the second.", code: `${INSTALL}\nscandrop-mcp` }
    ],
    scan: "Give your agent the path to a .glb or .gltf scan. Apps like Polycam export one from your phone.",
    ask: "Onboard /path/to/my-room.glb. Where can I fit a bookshelf?"
  },
  {
    name: "Remote",
    about: "Nothing to install. Your scan is uploaded, measured, and deleted right away. We keep the room's outline and furniture sizes for up to 7 days.",
    clients: [
      { name: "Claude Code", hint: "Run this in your terminal.", code: `claude mcp add --transport http scandrop ${URL}` },
      { name: "Claude", hint: "On claude.ai or in the desktop app, open Settings, then Connectors. Add a custom connector with this address.", code: URL },
      { name: "Codex", hint: "Run this in your terminal.", code: `codex mcp add scandrop --url ${URL}` },
      { name: "Cursor", hint: "Add this to ~/.cursor/mcp.json.", code: json({ url: URL }) },
      { name: "Other", hint: "Add this address to any client that supports remote MCP servers.", code: URL }
    ],
    scan: "Ask your agent to load your .glb scan. If it can't upload the file itself, it gives you a page to do it on.",
    ask: "Load /path/to/my-room.glb into Scandrop. Where can I fit a bookshelf?"
  }
];

export function Code({ children }: { children: string }) {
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

const TRIGGER = "data-[state=active]:bg-card focus-visible:ring-2 focus-visible:ring-ring";

export function Install() {
  return (
    <Tabs defaultValue={OPTIONS[0].name}>
      <div className="border-b px-6 py-5 md:px-10">
        <TabsList aria-label="Where Scandrop runs">
          {OPTIONS.map((option) => (
            <TabsTrigger key={option.name} value={option.name} className={TRIGGER}>{option.name}</TabsTrigger>
          ))}
        </TabsList>
      </div>
      {OPTIONS.map((option) => (
        <TabsContent key={option.name} value={option.name}>
          <ol>
            <Step n={1} title="Connect your client">
              <p className="text-sm text-muted-foreground">
                {option.about}
                {option.name === "Remote" ? null : (
                  <>
                    {" "}You need{" "}
                    <a className="underline underline-offset-2" href="https://docs.astral.sh/uv/">uv</a>.
                  </>
                )}
              </p>
              <Tabs defaultValue={option.clients[0].name}>
                <TabsList className="h-auto flex-wrap justify-start" aria-label="MCP client">
                  {option.clients.map((client) => (
                    <TabsTrigger key={client.name} value={client.name} className={TRIGGER}>{client.name}</TabsTrigger>
                  ))}
                </TabsList>
                {option.clients.map((client) => (
                  <TabsContent key={client.name} value={client.name} className="mt-3 space-y-3">
                    <p className="text-sm text-muted-foreground">{client.hint}</p>
                    <Code>{client.code}</Code>
                  </TabsContent>
                ))}
              </Tabs>
            </Step>
            <Step n={2} title="Ask about your room">
              <p className="text-sm text-muted-foreground">{option.scan}</p>
              <Code>{option.ask}</Code>
            </Step>
          </ol>
        </TabsContent>
      ))}
    </Tabs>
  );
}
