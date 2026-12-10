"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { FloorPlan } from "./floor-plan";
import { HowItWorks } from "./how-it-works";
import { Install } from "./install";
import { type Example, examples, heroExamples, obstacles } from "./sample";

const RoomView = dynamic(() => import("./room-view").then((module) => module.RoomView), { ssr: false });

const GITHUB = "https://github.com/Janjs/scandrop-mcp";

const TOOLS = [
  { title: "Load a scan", body: "Opens a .glb or .gltf file, then finds the floor and the furniture.", names: ["onboard_scene", "upload_scan"] },
  { title: "Read the room", body: "Returns the floor outline and every object, with positions and sizes in meters.", names: ["get_scene_graph", "get_scene_summary"] },
  { title: "Find a spot", body: "Searches the floor for places where an item of a given size fits.", names: ["find_free_spaces"] },
  { title: "Measure", body: "Gives the size of the room, or the gap between any two things in it.", names: ["measure"] },
  { title: "Get around", body: "Finds a route wide enough for a wheelchair, or the spots a robot vacuum can't reach.", names: ["find_path", "find_reachable_floor"] },
  { title: "Check a spot", body: "Tests one exact position and says what it would hit.", names: ["check_fit"] }
];

/** Cycles through the questions: type it, call the tool, show the answer. */
function useScript() {
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState(0);
  const [phase, setPhase] = useState(0); // 0 typing, 1 tool call, 2 result and answer
  const [playing, setPlaying] = useState(true);
  const [still, setStill] = useState(false);
  const item = heroExamples[index];
  const question = item.question;

  useEffect(() => {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setStill(true);
    setPlaying(false);
    setTyped(Infinity);
    setPhase(2);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const next = (delay: number, run: () => void) => {
      const timer = setTimeout(run, delay);
      return () => clearTimeout(timer);
    };
    if (typed < question.length) return next(typed === 0 ? 500 : 38, () => setTyped(typed + 1));
    if (phase === 0) return next(350, () => setPhase(1));
    if (phase === 1) return next(900, () => setPhase(2));
    return next(4200, () => {
      setIndex((index + 1) % heroExamples.length);
      setTyped(0);
      setPhase(0);
    });
  }, [playing, typed, phase, index, question]);

  return { item, question, typed, phase, playing, still, toggle: () => setPlaying((value) => !value) };
}

function AgentWindow({ script, className }: { script: ReturnType<typeof useScript>; className?: string }) {
  const { item, question, typed, phase, playing, toggle } = script;
  return (
    <div className={cn("border-x bg-card font-mono text-[0.78125rem] leading-5 shadow-[0_18px_40px_-16px_rgb(20_32_31/0.35)]", className)}>
      <Edge />
      <div className="flex h-9 items-center gap-2 border-b pl-4 pr-3">
        <span className="text-muted-foreground">your agent</span>
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "Pause the example" : "Play the example"}
          className="ml-auto rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
      </div>
      <div className="h-[13.25rem] space-y-3 p-4">
        <p>
          <span className="text-brand">❯ </span>
          {question.slice(0, typed)}
          {phase === 0 ? <span className="ml-px inline-block h-[1.1em] w-[7px] translate-y-[3px] bg-foreground" aria-hidden /> : null}
        </p>
        {phase >= 1 ? (
          <div>
            <p><span className="text-brand">● </span>scandrop - {item.tool} (MCP)</p>
            {item.input ? <p className="pl-[2ch] text-muted-foreground">{item.input}</p> : null}
            {phase === 2 ? <p className="pl-[2ch] text-muted-foreground">⎿ {item.output}</p> : null}
          </div>
        ) : null}
        {phase === 2 ? (
          <p><span className={item.ok ? "text-brand" : "text-destructive"}>● </span>{item.answer}</p>
        ) : null}
      </div>
      <Edge />
    </div>
  );
}

/** A section edge with Paper-style handles where it meets the frame. */
function Edge() {
  const handle = "absolute -top-[4px] h-[7px] w-[7px] border border-input bg-card";
  return (
    <div className="relative border-t" aria-hidden>
      <i className={cn(handle, "-left-[4px]")} />
      <i className={cn(handle, "-right-[4px]")} />
    </div>
  );
}

function SectionTitle({ title, body }: { title: string; body: string }) {
  return (
    <div className="space-y-3 px-6 pb-8 pt-16 md:px-10 md:pt-24">
      <h2 className="max-w-[22ch] text-balance text-3xl font-medium leading-[1.05] tracking-[-0.03em] md:text-[2.75rem]">{title}</h2>
      <p className="max-w-[58ch] text-pretty leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

function InAction() {
  const [item, setItem] = useState<Example>(examples[0]);
  return (
    <div className="grid border-t lg:grid-cols-[minmax(0,1fr)_22.5rem]">
      <div className="p-4 md:p-8">
        <FloorPlan example={item} />
      </div>
      <div className="flex flex-col gap-6 border-t p-6 lg:border-l lg:border-t-0 md:p-8">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Example question">
          {examples.map((option) => (
            <Button
              key={option.label}
              size="sm"
              variant={option === item ? "default" : "outline"}
              aria-pressed={option === item}
              onClick={() => setItem(option)}
            >
              {option.label}
            </Button>
          ))}
        </div>
        <p className="text-muted-foreground">{item.question}</p>
        <dl className="space-y-4 font-mono text-[0.8125rem] leading-6" aria-live="polite">
          <div>
            <dt className="font-sans text-sm text-muted-foreground">The model calls</dt>
            <dd className="break-words">{item.tool}<br />{item.input}</dd>
          </div>
          <div>
            <dt className="font-sans text-sm text-muted-foreground">Scandrop returns</dt>
            <dd>{item.output}</dd>
          </div>
        </dl>
        <p className="text-lg leading-snug">{item.answer}</p>
        <Button asChild className="mt-auto self-start"><Link href="/demo">Ask your own question</Link></Button>
      </div>
    </div>
  );
}

export function Landing() {
  const script = useScript();

  return (
    <div className="paper min-h-dvh overflow-x-clip">
      <div className="mx-auto max-w-[73.75rem] px-4 md:px-8">
        <header className="flex h-[4.5rem] items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-6 w-6" />
            Scandrop
          </Link>
          <nav className="flex items-center gap-5 text-[0.9375rem]">
            <Link className="hover:underline" href="/demo">Demo</Link>
            <a className="hover:underline" href={GITHUB}>GitHub</a>
          </nav>
        </header>

        <main>
          <section className="pb-20 pt-6">
            <h1 className="max-w-[22ch] text-balance text-[clamp(1.85rem,5vw,3.6rem)] font-medium leading-[1.04] tracking-[-0.035em]">
              MCP for understanding floor plans and 3D spaces
            </h1>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
              <p className="max-w-[46ch] text-[1.0625rem] leading-relaxed text-muted-foreground">
                Give any LLM a 3D scan and ask about the room.
              </p>
              <div className="flex gap-2.5">
                <Button asChild size="lg"><a href="#install">Install</a></Button>
                <Button asChild size="lg" variant="outline" className="bg-card"><Link href="/demo">Try the demo</Link></Button>
              </div>
            </div>

            <div className="relative mt-8">
              <div className="border-x bg-muted shadow-[0_30px_70px_-34px_rgb(20_32_31/0.45)]">
                <Edge />
                <div className="flex h-11 items-center justify-between border-b bg-card px-4 text-sm">
                  <span className="font-medium">room.glb</span>
                  <span className="text-muted-foreground">{obstacles.length} objects found</span>
                </div>
                <div className="h-[20.625rem] sm:h-[28.75rem] md:h-[33.75rem] md:pl-[22%]">
                  <RoomView example={script.phase === 2 ? script.item : null} still={script.still} />
                </div>
                <Edge />
              </div>
              <AgentWindow script={script} className="relative z-10 mx-3 -mt-6 md:absolute md:-left-6 md:bottom-[-1.75rem] md:m-0 md:w-[25rem]" />
            </div>
          </section>

          <div className="border-x bg-card">
            <section id="install" className="scroll-mt-4" aria-label="Install">
              <Edge />
              <SectionTitle title="Install it" body="Run it locally, or use the remote server with nothing to install." />
              <div className="border-t"><Install /></div>
            </section>

            <section id="in-action" aria-label="See it in action">
              <Edge />
              <SectionTitle title="See it in action" body="This is the plan Scandrop measured from the room at the top. Pick a question to see the answer." />
              <InAction />
            </section>

            <section aria-label="Tools">
              <Edge />
              <SectionTitle title="The model asks, Scandrop measures" body="LLMs are bad at judging distances from a picture. Scandrop gives them tools that do the geometry in code and answer in meters." />
              <div className="grid border-t sm:grid-cols-2">
                {TOOLS.map((tool) => (
                  <div key={tool.title} className="space-y-2 border-b p-6 last:border-b-0 sm:odd:border-r md:p-10 sm:[&:nth-last-child(-n+2)]:border-b-0">
                    <h3 className="font-medium">{tool.title}</h3>
                    <p className="max-w-[44ch] text-[0.9375rem] leading-relaxed text-muted-foreground">{tool.body}</p>
                    <p className="font-mono text-[0.8125rem] text-brand">{tool.names.join(", ")}</p>
                  </div>
                ))}
              </div>
            </section>

            <section id="how-it-works" className="scroll-mt-4" aria-label="How it works">
              <Edge />
              <SectionTitle title="How it works" body="Scandrop turns a 3D scan into a graph your agent can read." />
              <HowItWorks />
              <Edge />
            </section>
          </div>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-4 py-10 text-sm text-muted-foreground">
          <span>Scandrop</span>
          <a className="hover:text-foreground hover:underline" href={GITHUB}>Source on GitHub</a>
        </footer>
      </div>
    </div>
  );
}
