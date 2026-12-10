import { cn } from "@/lib/utils";

import { floor, obstacles } from "./sample";

type Point = [x: number, y: number, z: number];

// The logo's blues, and the same shading in grey: top, left side, right side.
const BLUE = ["#A9C4F0", "#1F5FD6", "#5F93EC"];
const GREY = ["#F1F4F4", "#B4C0C1", "#D3DBDC"];
const FLOOR = ["#EBDCC2", "#CDB993", "#DCC9A5"];

const iso = (points: Point[]) => points.map(([x, y, z]) => `${((x - z) * 0.866).toFixed(3)},${((x + z) * 0.5 - y).toFixed(3)}`).join(" ");

/** A box seen from above one corner, like the logo. */
function Box({ min, max, shades }: { min: Point; max: Point; shades: string[] }) {
  const [x, y, z] = min;
  const [X, Y, Z] = max;
  return (
    <g strokeLinejoin="round" strokeWidth={0.012}>
      <polygon points={iso([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]])} fill={shades[0]} stroke={shades[0]} />
      <polygon points={iso([[x, Y, Z], [X, Y, Z], [X, y, Z], [x, y, Z]])} fill={shades[1]} stroke={shades[1]} />
      <polygon points={iso([[X, Y, z], [X, Y, Z], [X, y, Z], [X, y, z]])} fill={shades[2]} stroke={shades[2]} />
    </g>
  );
}

const range = (values: number[]) => [Math.min(...values), Math.max(...values)];
const [minX, maxX] = range(floor.map(([x]) => x));
const [minZ, maxZ] = range(floor.map(([, z]) => z));

const furniture = obstacles
  .map((o) => {
    const [x, X] = range(o.footprint_xz.map(([px]) => px));
    const [z, Z] = range(o.footprint_xz.map(([, pz]) => pz));
    const top = o.obb.center[1] + o.obb.extent[1] / 2;
    return { id: o.id, label: o.semantic.label, size: `${(X - x).toFixed(1)} × ${(Z - z).toFixed(1)} m`, min: [x, 0, z] as Point, max: [X, top, Z] as Point };
  })
  // Furthest from the corner we look from goes first.
  .sort((a, b) => a.min[0] + a.min[2] - b.min[0] - b.min[2]);

function Laptop() {
  return (
    <svg viewBox="0 0 240 152" className="h-auto w-full" aria-hidden>
      <rect x="28" y="2" width="184" height="126" rx="9" className="fill-foreground" />
      <rect x="35" y="9" width="170" height="112" rx="3" className="fill-card" />
      {/* A chat with an agent */}
      <rect x="95" y="22" width="98" height="26" rx="8" fill={BLUE[1]} />
      <rect x="107" y="32" width="74" height="6" rx="3" fill={BLUE[0]} />
      <rect x="47" y="58" width="112" height="50" rx="8" fill={GREY[2]} />
      {[70, 80, 90].map((y, k) => <rect key={y} x="59" y={y} width={[88, 76, 48][k]} height="6" rx="3" fill="#93A2A3" />)}
      <path d="M4 132h232v6a10 10 0 0 1-10 10H14a10 10 0 0 1-10-10z" fill={GREY[1]} />
      <path d="M100 132h40a6 6 0 0 1-6 5h-28a6 6 0 0 1-6-5z" fill="#93A2A3" />
    </svg>
  );
}

function Scan() {
  return (
    <svg viewBox="-4.5 -4.2 9 6.6" className="mx-auto h-auto w-full max-w-[13rem]" role="img" aria-label="A 3D scan of a furnished room">
      <Box min={[minX, -0.12, minZ]} max={[maxX, 0, maxZ]} shades={FLOOR} />
      {furniture.map((o) => <Box key={o.id} min={o.min} max={o.max} shades={BLUE} />)}
    </svg>
  );
}

function Server() {
  return (
    <svg viewBox="-2.1 -3.15 4.2 5.35" className="mx-auto h-auto w-[62%]" aria-hidden>
      {[0, 1].map((i) => (
        <g key={i}>
          <Box min={[0, i * 0.85, 0]} max={[2.2, i * 0.85 + 0.65, 2.2]} shades={GREY} />
          {[0.3, 0.6].map((x) => (
            <polygon key={x} points={iso([[x, i * 0.85 + 0.38, 2.2], [x + 0.16, i * 0.85 + 0.38, 2.2], [x + 0.16, i * 0.85 + 0.24, 2.2], [x, i * 0.85 + 0.24, 2.2]])} fill={BLUE[1]} />
          ))}
        </g>
      ))}
      <Box min={[0, 1.7, 0]} max={[2.2, 2.35, 2.2]} shades={BLUE} />
    </svg>
  );
}

const NODES: Array<[label: string, x: number, y: number]> = [["bed", 59, 24], ["kitchen", 261, 24], ["table", 59, 136], ["storage", 261, 136]];

function Graph() {
  return (
    <svg viewBox="0 0 320 160" className="h-auto w-full" role="img" aria-label="A graph of the room, linked to each piece of furniture and its size" textAnchor="middle">
      {NODES.map(([label, x, y]) => <path key={label} d={`M160 80L${x} ${y}`} className="stroke-muted-foreground" strokeWidth={1.25} />)}
      {NODES.map(([label, x, y]) => (
        <g key={label} transform={`translate(${x} ${y})`}>
          <rect x={-58} y={-22} width={116} height={44} rx={7} className="fill-card stroke-input" />
          <text y={-3} fontSize={14} className="fill-foreground font-medium">{label}</text>
          <text y={14} fontSize={12.5} className="fill-muted-foreground">{furniture.find((o) => o.label === label)?.size}</text>
        </g>
      ))}
      <rect x={115} y={58} width={90} height={44} rx={22} className="fill-brand" />
      <text x={160} y={85} fontSize={15} className="fill-white font-semibold">room</text>
    </svg>
  );
}

/** A piece of arrow: across on wide screens, down on phones. */
function Line({ head = false, back = false }: { head?: boolean; back?: boolean }) {
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col items-center", back ? "lg:flex-row-reverse" : "lg:flex-row")} aria-hidden>
      <i className={cn("h-8 w-[3px] bg-current lg:h-[3px] lg:w-auto lg:flex-1", head && "h-5")} />
      {head ? (
        <svg viewBox="0 0 12 14" className={cn("h-5 w-4 shrink-0 rotate-90", back ? "lg:rotate-180" : "lg:rotate-0")}>
          <path d="M0 0l12 7-12 7z" fill="currentColor" />
        </svg>
      ) : null}
    </div>
  );
}

/** Something on its way between the two, sitting on its arrow. */
function Trip({ label, what, back = false, children }: { label: string; what: string; back?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col items-center", back ? "text-brand lg:flex-row-reverse" : "text-foreground lg:flex-row")}>
      <Line back={back} />
      <figure className="w-full max-w-[21rem] overflow-hidden rounded-lg border-2 border-current bg-card lg:w-[21rem]">
        <figcaption className={cn("flex items-baseline justify-between gap-3 px-4 py-2", back ? "bg-brand text-white" : "bg-foreground text-background")}>
          <span className="font-semibold">{label}</span>
          <span className="text-sm opacity-90">{what}</span>
        </figcaption>
        <div className="p-4">{children}</div>
      </figure>
      <Line back={back} head />
    </div>
  );
}

function Place({ title, body, className, children }: { title: string; body: string; className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("mx-auto flex w-full max-w-[21rem] flex-col items-center justify-center gap-5 rounded-lg border bg-muted p-5 text-center", className)}>
      {children}
      <div className="space-y-1">
        <h3 className="font-medium">{title}</h3>
        <p className="text-balance text-[0.9375rem] leading-snug text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

export function HowItWorks() {
  return (
    <div className="space-y-8 border-t px-6 py-12 md:px-10">
      <div className="grid lg:grid-cols-[13rem_minmax(0,1fr)_13rem]">
        <Place title="Your computer" body="Where your agent runs" className="lg:row-span-2">
          <Laptop />
        </Place>
        <div className="lg:pb-3">
          <Trip label="You send" what="a 3D scan"><Scan /></Trip>
        </div>
        <Place title="Scandrop MCP server" body="Measures the floor and furniture" className="lg:row-span-2">
          <Server />
        </Place>
        <div className="lg:col-start-2 lg:pt-3">
          <Trip label="You get back" what="a graph of the room" back><Graph /></Trip>
        </div>
        <Place title="Your computer" body="Your agent uses the graph to answer" className="lg:hidden" />
      </div>
      <p className="mx-auto max-w-[60ch] text-pretty text-center text-sm leading-relaxed text-muted-foreground">
        With Local, the server runs on your computer and your scan never leaves it. With Remote, your scan is deleted as soon as it&apos;s measured.
      </p>
    </div>
  );
}
