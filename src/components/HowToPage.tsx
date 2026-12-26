import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  Box,
  Check,
  ClipboardList,
  Clock3,
  Copy,
  Cpu,
  Download,
  FileText,
  FlaskConical,
  LayoutGrid,
  Play,
  Search,
  Settings,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { DIAGNOSTIC_TEST_DEFS } from '../sim/diagnostics';

export type HowToTargetTab =
  | 'floor'
  | 'delay'
  | 'safety'
  | 'strategy'
  | 'export'
  | 'inventory'
  | 'orders'
  | 'rack_loading'
  | 'analytics'
  | 'case_study'
  | 'diagnostics'
  | 'settings';

type FeatureCategory = 'All' | 'Operations' | 'Analysis' | 'Control & Safety' | 'Engineering';

interface FeatureGuide {
  id: string;
  tab: HowToTargetTab | 'demo';
  name: string;
  category: Exclude<FeatureCategory, 'All'>;
  icon: React.ReactNode;
  summary: string;
  useFor: string;
  steps: string[];
  actionLabel: string;
}

const CLI_COMMANDS = [
  { label: 'Install dependencies', cmd: 'npm install' },
  { label: 'Start local dev server (port 3000)', cmd: 'npm run dev' },
  { label: 'Run TypeScript check', cmd: 'npm run lint' },
  { label: 'Build production bundle', cmd: 'npm run build' },
  {
    label: 'Run Node-compatible diagnostics',
    cmd: `npx tsx -e "import { DIAGNOSTIC_TEST_DEFS, runDiagnosticTestById } from './src/sim/diagnostics.ts'; (async () => { for (const d of DIAGNOSTIC_TEST_DEFS) { if (d.id === 'sandbox_fallback') continue; const r = await runDiagnosticTestById(d.id, 133742); console.log(r.status, d.id, '-', r.actual); } })();"`,
  },
];

export const HowToPage: React.FC<{
  onOpenTab: (tab: HowToTargetTab) => void;
  onStartDemo: () => void;
}> = ({ onOpenTab, onStartDemo }) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<FeatureCategory>('All');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const testCount = DIAGNOSTIC_TEST_DEFS.length;

  const features: FeatureGuide[] = useMemo(
    () => [
      {
        id: 'demo',
        tab: 'demo',
        name: 'Guided Demo (~2 min)',
        category: 'Operations',
        icon: <Play className="h-4 w-4 text-sky-400" />,
        summary:
          'Interactive walkthrough on the Holiday Peak scenario (fixed seed) comparing FIFO against Earliest Cut-Off prioritization step by step.',
        useFor:
          'Learning the simulator quickly, onboarding stakeholders, or presenting why deadline-based prioritization reduces late risk without modifying your own settings.',
        steps: [
          'Click Demo in the top header (or Guided Demo on the Landing page).',
          'Step through FIFO baseline → bottleneck highlight → Earliest Cut-Off → live comparison using Next, Back, or Skip.',
          'Click Exit anytime; your previous configuration and simulation state are restored automatically.',
        ],
        actionLabel: 'Start Demo',
      },
      {
        id: 'floor',
        tab: 'floor',
        name: 'Live Floor',
        category: 'Operations',
        icon: <LayoutGrid className="h-4 w-4 text-sky-400" />,
        summary:
          'Real-time 160 × 100 cell Canvas visualization with zoom/pan, Rack Finder (left), Station Monitor (color + icon + ID labels), live Inspector (right), and Manual Control.',
        useFor:
          'Watching congestion hotspots, tracing individual robots and racks, inspecting station queues, checking fill levels, or manually assigning and driving tasks.',
        steps: [
          'Drag to pan and scroll to zoom across the floor. Toggle heatmap, routes, and priority overlays as needed.',
          'Click any robot, rack, or station directly on the canvas to highlight its route, queue, or incoming robots.',
          'Use Rack Finder to filter by ID, SKU, tote, order, rack type, fill %, status, priority, or cut-off time. Click a result to center on it and open its 4 × 4 Rack Details.',
          'In Station Monitor, filter by type (IN / PK / OB) or health badge and sort problem stations to the top.',
          'Open Manual Control to switch between Automatic and Manual modes, use Check Fill / Fill & Ship on tote racks, build multi-stop routes, or drive a selected robot with Arrow keys.',
        ],
        actionLabel: 'Open Live Floor',
      },
      {
        id: 'delay',
        tab: 'delay',
        name: 'Delay Analyzer',
        category: 'Analysis',
        icon: <Clock3 className="h-4 w-4 text-amber-400" />,
        summary:
          'Breaks every slow or late rack trip into 7 additive components: waiting for robot, travel, congestion, station queue, handling, charging, and fault.',
        useFor:
          'Root-cause analysis of missed cut-offs—figuring out whether delays stem from too few robots, aisle jams, slow workers, long queues, or battery/fault downtime.',
        steps: [
          'Let the simulation run (or crank speed to 20x / 100x) so rack trips complete.',
          'Open Delay Analyzer to see ranked delay causes across late and slow trips.',
          'Inspect individual trip breakdowns (the 7 segments strictly sum to total trip duration) and click linked racks, robots, or stations to jump straight to them.',
        ],
        actionLabel: 'Open Delay Analyzer',
      },
      {
        id: 'safety',
        tab: 'safety',
        name: 'Safety Controls & Incident Log',
        category: 'Control & Safety',
        icon: <ShieldAlert className="h-4 w-4 text-red-400" />,
        summary:
          'Operational safety controls covering restricted floor zones, station lockout/tagout (LOTO), faulty robot emergency stops, and an auditable incident log.',
        useFor:
          'Testing safety governance, simulating maintenance zones or station outages, and verifying that manual and automatic commands cannot bypass active locks.',
        steps: [
          'Create a Restricted Zone by entering a zone name, grid bounds, and reason—cells render cross-hatched on the Live Floor and stay blocked even when clearing operational aisles.',
          'Lock out a station (LOTO) with a reason to reject open, pause, and task assignments until unlocked with explicit confirmation.',
          'Stop a faulty robot by Robot ID (e.g., RB-0001) and fault description; automatic repair timers pause until you confirm restart.',
          'Review every blocked bypass attempt and confirmed release in the Incident Log.',
        ],
        actionLabel: 'Open Safety',
      },
      {
        id: 'strategy',
        tab: 'strategy',
        name: 'Strategy Lab & 10-Seed Experiment',
        category: 'Analysis',
        icon: <FlaskConical className="h-4 w-4 text-violet-400" />,
        summary:
          'Customize all 6 scheduling decision points using built-in rules, a weighted factor builder, or sandboxed JavaScript, and run paired multi-seed experiments.',
        useFor:
          'Comparing FIFO, Earliest Cut-Off, Highest Priority, or your own dispatch logic fairly on identical seeds, demand, and traffic rules.',
        steps: [
          'Pick a preset bundle or edit any decision slot (order release, rack selection, outbound sequencing, etc.).',
          'For custom JavaScript, write your scoring function and apply—it runs in an isolated Web Worker sandbox with a hard timeout and safe fallback on error.',
          'Click Save to store custom bundles in your browser (localStorage).',
          'Use the Experiment Panel to run paired 10-seed comparisons (e.g., 15-min Headline, 5-min, or Tight Cut-Off Stress) with progress tracking, cancel button, mean/min–max ranges, and win/tie/loss counts.',
        ],
        actionLabel: 'Open Strategy Lab',
      },
      {
        id: 'export',
        tab: 'export',
        name: 'Data Export & SQL Kit',
        category: 'Analysis',
        icon: <Download className="h-4 w-4 text-emerald-400" />,
        summary:
          'Exports 7 structured CSV tables (orders, order_lines, racks, robots, tasks, stations, events) stamped with run_id, seed, strategy, and scenario_id, plus sample SQL queries.',
        useFor:
          'Building external Tableau/Power BI dashboards, running ad-hoc SQL/Python analysis, or auditing simulation KPIs outside the browser.',
        steps: [
          'Run your target scenario or wait until orders have been picked and shipped.',
          'Open Data Export and click Refresh if needed to capture the latest snapshot.',
          'Download any of the 7 CSV tables.',
          'Copy the provided SQL queries to reproduce live KPIs (total orders, shipped orders/units, late orders, and on-time %) directly against the exported files.',
        ],
        actionLabel: 'Open Data Export',
      },
      {
        id: 'inventory',
        tab: 'inventory',
        name: 'Inventory',
        category: 'Operations',
        icon: <Box className="h-4 w-4 text-sky-400" />,
        summary:
          'Live SKU-level stock view showing exact quantities across every conservation bucket (inbound dock, storage, totes, awaiting shipment, shipped).',
        useFor:
          'Verifying stock availability by fast/medium/slow movers and confirming zero negative counts or lost units at any point in a run.',
        steps: [
          'Open Inventory while the simulation runs (or paused on a single tick).',
          'Check conservation totals against the ledger equation: inboundDock + inStorage + inTotes + awaitingShipment + shipped = initialTotal + inboundReceivedTotal.',
          'Use fast/slow SKU velocity differences to decide what to prioritize in Rack Loading or Strategy Lab.',
        ],
        actionLabel: 'Open Inventory',
      },
      {
        id: 'orders',
        tab: 'orders',
        name: 'Orders',
        category: 'Operations',
        icon: <ClipboardList className="h-4 w-4 text-sky-400" />,
        summary:
          'Live order queue tracking priority class (Same-Day, Expedited, Standard), carrier, line items, status, cut-off countdown, and late flags.',
        useFor:
          'Auditing which orders are at risk of missing carrier cut-offs and verifying that Earliest Cut-Off and Highest Priority reorder work as expected.',
        steps: [
          'Open Orders to inspect active, picked, staged, and shipped orders.',
          'Compare cut-off times against the simulation clock in the top header.',
          'Switch scenarios (e.g., Tight Cut-Off Stress in Settings) to observe late orders and priority behavior clearly.',
        ],
        actionLabel: 'Open Orders',
      },
      {
        id: 'rack_loading',
        tab: 'rack_loading',
        name: 'Rack Loading',
        category: 'Control & Safety',
        icon: <Cpu className="h-4 w-4 text-cyan-400" />,
        summary:
          'Interactive 4 × 4 rack section editor for dragging inbound SKUs onto racks manually, plus configurable automatic stow placement rules.',
        useFor:
          'Testing slotting policies (fast movers near stations, group same SKU, spread SKU, emptiest first, priority, or destination bank) and checking capacity validation rules.',
        steps: [
          'Select an inbound SKU from the queue and drag it onto a cell in the 4 × 4 grid for any rack ID (e.g., R-0001).',
          'Observe strict validation: overfilling a section, mixing different SKUs in one section, or putting loose SKUs on a tote rack are rejected with clear messages.',
          'Select an Auto stow rule to immediately change how newly arriving inbound inventory is distributed across storage racks.',
        ],
        actionLabel: 'Open Rack Loading',
      },
      {
        id: 'analytics',
        tab: 'analytics',
        name: 'Analytics',
        category: 'Analysis',
        icon: <BarChart3 className="h-4 w-4 text-sky-400" />,
        summary:
          'Live throughput sparklines (stowed, picked, shipped units/hr), resource utilization bars, rack trip timing percentiles, searchable rack table, and filterable event log.',
        useFor:
          'Monitoring steady-state throughput, identifying under- or over-utilized stations, exporting rack-level CSV summaries, and auditing event history.',
        steps: [
          'Open Analytics to view live throughput trends and station/robot utilization.',
          'Compare Average vs. P95 times across wait, travel, queue, at-station, and return phases.',
          'Filter the Rack table or Event Log by ID/order, export Rack or Event CSVs, or generate an end-of-run summary report.',
        ],
        actionLabel: 'Open Analytics',
      },
      {
        id: 'case_study',
        tab: 'case_study',
        name: 'Case Study',
        category: 'Engineering',
        icon: <FileText className="h-4 w-4 text-emerald-400" />,
        summary:
          'Structured portfolio write-up covering the problem, approach, material flow, assumptions, experiment design, measured results, deadlock prevention before/after, and limitations.',
        useFor:
          'Reading the headline findings without running simulations first, or reviewing methodology and honest trade-offs before sharing the project.',
        steps: [
          'Open Case Study from the Landing page or top tab bar.',
          'Compare the 15-min Headline, Tight Cut-Off Stress, and 5-min tables—all populated directly from actual experiment output (src/data/experiments.json).',
          'Run a fresh experiment in Strategy Lab to update the displayed results live.',
        ],
        actionLabel: 'Open Case Study',
      },
      {
        id: 'diagnostics',
        tab: 'diagnostics',
        name: 'Diagnostics',
        category: 'Engineering',
        icon: <Activity className="h-4 w-4 text-emerald-400" />,
        summary: `${testCount} automated self-tests running in an isolated worker copy—covering inventory conservation, zero collisions, determinism, safety locks, CSV/SQL reconciliation, strategy divergence, 1,000-robot stress, and deadlock-rate regression.`,
        useFor:
          'Verifying engine correctness after parameter or strategy changes, proving fault detectors actually fire on injected errors, and exporting JSON QA reports.',
        steps: [
          'Check the Healthy / Warning / Error badge in the top header—clicking it opens Diagnostics.',
          'Run Quick Tests for fast validation or Full Tests to include multi-seed and 1,000-robot stress checks.',
          'Inspect Expected vs. Actual values for every test and click Export JSON to save the report.',
        ],
        actionLabel: 'Open Diagnostics',
      },
      {
        id: 'settings',
        tab: 'settings',
        name: 'Settings & Event Injection',
        category: 'Control & Safety',
        icon: <Settings className="h-4 w-4 text-slate-300" />,
        summary:
          'Edit scenario presets, random seed, robot count (50–2,000), racks (100–3,500), stations, SKUs, worker times/variance, arrival rates, battery threshold, and fault injections.',
        useFor:
          'Reproducing an exact run with a fixed seed, sizing the warehouse up or down, and stress-testing peak surges or disruptions.',
        steps: [
          'Pick a Scenario Preset (e.g., Holiday Peak, Tight Cut-Off, Inbound Surge) or customize individual parameters.',
          'Set the same Random Seed whenever you want reproducible, apples-to-apples comparisons.',
          'Apply changes to reset the simulation cleanly with the new settings.',
          'Use Inject Event controls to trigger disruptions such as aisle blocks, late trucks, or station issues during a live run.',
        ],
        actionLabel: 'Open Settings',
      },
    ],
    [testCount],
  );

  const categories: FeatureCategory[] = ['All', 'Operations', 'Analysis', 'Control & Safety', 'Engineering'];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return features.filter((f) => {
      const catOk = category === 'All' || f.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q) ||
        f.useFor.toLowerCase().includes(q) ||
        f.steps.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [features, query, category]);

  const copyCommand = (cmd: string, idx: number) => {
    navigator.clipboard?.writeText(cmd).catch(() => {});
    setCopiedIdx(idx);
    window.setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1600);
  };

  const handleFeatureAction = (tab: HowToTargetTab | 'demo') => {
    if (tab === 'demo') onStartDemo();
    else onOpenTab(tab);
  };

  return (
    <article className="mx-auto max-w-5xl space-y-10 py-6 text-slate-200">
      {/* Header */}
      <header className="space-y-3 border-b border-[#1d2b40] pb-6">
        <div className="flex items-center gap-2 text-xs font-medium text-sky-400">
          <BookOpen className="h-4 w-4" />
          <span>Step-by-Step User Guide &amp; Feature Reference</span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-50">
          How to Run &amp; Use Warehouse Flow Simulator
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-400">
          Everything runs locally in your browser using Web Workers, HTML5 Canvas, and 100% synthetic data—no backend, login, API keys, or external services required. Follow the quick start below or browse each feature to see what it does and what to use it for.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            onClick={onStartDemo}
            className="flex items-center gap-1.5 rounded-md bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
          >
            <Play className="h-3.5 w-3.5" /> Start 2-Min Guided Demo
          </button>
          <button
            onClick={() => onOpenTab('floor')}
            className="flex items-center gap-1.5 rounded-md border border-[#2a3b56] bg-[#121c2c] px-4 py-2 text-xs font-medium text-slate-100 hover:bg-[#192840]"
          >
            <LayoutGrid className="h-3.5 w-3.5" /> Open Live Floor
          </button>
          <button
            onClick={() => onOpenTab('strategy')}
            className="flex items-center gap-1.5 rounded-md border border-[#2a3b56] bg-[#121c2c] px-4 py-2 text-xs font-medium text-slate-100 hover:bg-[#192840]"
          >
            <FlaskConical className="h-3.5 w-3.5" /> Open Strategy Lab
          </button>
        </div>
      </header>

      {/* 1. Quick-Start Step-by-Step */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-100">01. Quick-Start Walkthrough</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[
            {
              step: 'Step 1',
              title: 'Launch or open the app',
              body: 'In the hosted preview, click Guided Demo or Open Simulator on the Landing page. To run locally, execute npm install followed by npm run dev and open http://localhost:3000.',
              action: () => onOpenTab('floor'),
              label: 'Live Floor',
            },
            {
              step: 'Step 2',
              title: 'Control simulation playback',
              body: 'Use Play / Pause, Step (advance exactly 1 fixed 0.25s tick), Reset, and speed controls (1x, 5x, 20x, 100x) in the sticky top header.',
              action: () => onOpenTab('floor'),
              label: 'Try Playback',
            },
            {
              step: 'Step 3',
              title: 'Inspect live floor operations',
              body: 'Pan/zoom the 160 × 100 grid, click any robot, rack, or station, or use Rack Finder and Station Monitor to track fill levels, queues, and incoming ETAs.',
              action: () => onOpenTab('floor'),
              label: 'Inspect Floor',
            },
            {
              step: 'Step 4',
              title: 'Diagnose delays & enforce safety',
              body: 'Open Delay Analyzer to see the 7 additive time buckets causing slow/late trips. Open Safety to test restricted zones, station LOTO lockouts, and robot emergency stops.',
              action: () => onOpenTab('delay'),
              label: 'Delay Analyzer',
            },
            {
              step: 'Step 5',
              title: 'Compare scheduling strategies fairly',
              body: 'Open Strategy Lab to tweak the 6 decision slots or run the paired 10-seed experiment comparing FIFO, Earliest Cut-Off, and Highest Priority on identical demand.',
              action: () => onOpenTab('strategy'),
              label: 'Strategy Lab',
            },
            {
              step: 'Step 6',
              title: 'Export data & verify correctness',
              body: 'Download the 7 Tableau-ready CSVs and SQL queries in Data Export. Run Quick or Full self-tests in Diagnostics to confirm inventory conservation, zero collisions, and deadlock limits.',
              action: () => onOpenTab('export'),
              label: 'Data Export',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="flex flex-col justify-between rounded-md border border-[#1d2b40] bg-[#0e1623] p-4"
            >
              <div>
                <div className="font-mono text-[11px] font-medium text-sky-400">{item.step}</div>
                <h3 className="mt-1 text-sm font-semibold text-slate-100">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.body}</p>
              </div>
              <button
                onClick={item.action}
                className="mt-3 inline-flex w-fit items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200"
              >
                {item.label} <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Running Locally (CLI) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-sky-400" />
          <h2 className="text-xl font-semibold text-slate-100">02. Running &amp; Testing Locally</h2>
        </div>
        <p className="text-xs text-slate-400">
          Use these commands if you are running a local clone of the project. Note: <span className="font-mono text-slate-300">sandbox_fallback</span> requires a browser Blob Worker and runs inside the in-app Diagnostics tab instead of Node CLI.
        </p>
        <div className="space-y-2 rounded-md border border-[#1d2b40] bg-[#0c1420] p-4">
          {CLI_COMMANDS.map((item, idx) => (
            <div
              key={item.label}
              className="flex flex-col gap-1.5 border-b border-[#182436] pb-2.5 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-slate-400">{item.label}</div>
                <code className="mt-0.5 block overflow-x-auto whitespace-nowrap font-mono text-xs text-emerald-300">
                  {item.cmd}
                </code>
              </div>
              <button
                onClick={() => copyCommand(item.cmd, idx)}
                className="inline-flex w-fit shrink-0 items-center gap-1 rounded border border-[#24344d] bg-[#131e30] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#1c2b44]"
              >
                {copiedIdx === idx ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Feature-by-Feature Guide */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">03. Feature Guide: What Each Tab Does</h2>
            <p className="mt-1 text-xs text-slate-400">
              Search or filter all {features.length} features to see what each one does, when to use it, and step-by-step instructions.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search features, workflows…"
              className="w-full rounded-md border border-[#223047] bg-[#0e1623] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                category === cat
                  ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                  : 'border-[#223047] bg-[#0e1623] text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-md border border-[#1d2b40] bg-[#0e1623] p-6 text-center text-xs text-slate-400">
              No features match &ldquo;{query}&rdquo;. Clear the search box to see all guides.
            </div>
          ) : (
            filtered.map((f) => (
              <div
                key={f.id}
                className="rounded-md border border-[#1d2b40] bg-[#0e1623] p-4 transition-colors hover:border-[#2a3f5e]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#223047] bg-[#131e30]">
                      {f.icon}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-100">{f.name}</h3>
                        <span className="rounded border border-[#223047] bg-[#0b1320] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                          {f.category}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">{f.summary}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleFeatureAction(f.tab)}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-[#2a3b56] bg-[#131e30] px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-[#1c2b44]"
                  >
                    {f.actionLabel} <ArrowRight className="h-3 w-3" />
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#182436] pt-3 md:grid-cols-12">
                  <div className="md:col-span-5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      What It&apos;s Used For
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">{f.useFor}</p>
                  </div>
                  <div className="md:col-span-7">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      How To Use It
                    </div>
                    <ol className="mt-1 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-300">
                      {f.steps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* 4. Material Flow, Rules & Legend */}
      <section className="space-y-4 border-t border-[#1d2b40] pt-6">
        <h2 className="text-xl font-semibold text-slate-100">04. Material Flow, Traffic Rules &amp; Color Legend</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2 rounded-md border border-[#1d2b40] bg-[#0e1623] p-4 text-xs leading-relaxed text-slate-300">
            <h3 className="text-sm font-semibold text-slate-100">6-Stage Material Flow</h3>
            <ol className="list-decimal space-y-1 pl-4 text-slate-400">
              <li><strong className="text-slate-200">Inbound:</strong> Shipments arrive at west dock doors with SKUs and quantities.</li>
              <li><strong className="text-slate-200">Stow:</strong> Robots carry storage racks to inbound stations (<span className="font-mono text-sky-300">IN</span>) for loading.</li>
              <li><strong className="text-slate-200">Storage:</strong> Loaded racks return to home pods across the central grid.</li>
              <li><strong className="text-slate-200">Picking &amp; Sorting:</strong> Robots deliver needed racks to pick stations (<span className="font-mono text-purple-300">PK</span>), where workers pick items into order totes.</li>
              <li><strong className="text-slate-200">Tote Loading:</strong> Completed totes load onto empty sections of tote racks (1 tote per section).</li>
              <li><strong className="text-slate-200">Outbound:</strong> Robots bring tote racks to matching carrier docks (<span className="font-mono text-orange-300">OB</span>), where totes are staged and shipped on scheduled trucks.</li>
            </ol>
            <p className="pt-1 font-mono text-[11px] text-emerald-300">
              inboundDock + inStorage + inTotes + awaitingShipment + shipped === initialTotal + inboundReceivedTotal
            </p>
          </div>

          <div className="space-y-3 rounded-md border border-[#1d2b40] bg-[#0e1623] p-4 text-xs text-slate-300">
            <h3 className="text-sm font-semibold text-slate-100">Station Legend &amp; Controls</h3>
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400">Station Types (always paired with ID prefix):</div>
              <div className="flex flex-wrap gap-2">
                <span className="rounded border border-blue-500/40 bg-blue-500/15 px-2 py-0.5 font-mono text-[11px] text-blue-300">IN-xx Inbound (Blue)</span>
                <span className="rounded border border-purple-500/40 bg-purple-500/15 px-2 py-0.5 font-mono text-[11px] text-purple-300">PK-xx Pick (Purple)</span>
                <span className="rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[11px] text-orange-300">OB-xx Outbound (Orange)</span>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400">Health Badges:</div>
              <div className="flex flex-wrap gap-2">
                <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">Green: Running</span>
                <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">Yellow: Busy / Queue Near Limit</span>
                <span className="rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300">Red: Blocked / Closed / At Risk</span>
                <span className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">Grey: Idle</span>
              </div>
            </div>
            <div className="space-y-1 border-t border-[#182436] pt-2 text-slate-400">
              <div><strong className="text-slate-200">Traffic discipline:</strong> Robots follow a strict checkerboard one-way lane graph with space-time reservations, exit admission at intersections, and single-file station queues.</div>
              <div><strong className="text-slate-200">Keyboard shortcut:</strong> Select a robot in Manual Control mode and press <span className="font-mono text-slate-200">ArrowUp / Down / Left / Right</span> to drive cell by cell.</div>
            </div>
          </div>
        </div>
      </section>
    </article>
  );
};
