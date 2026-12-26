import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Box,
  ClipboardList,
  Clock3,
  Cpu,
  Download,
  FileText,
  FlaskConical,
  HelpCircle,
  Home,
  LayoutGrid,
  Pause,
  Play,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  StepForward,
} from 'lucide-react';
import { FloorCanvas, FloorLayers, MapMetaPayload } from './components/FloorCanvas';
import { InspectedPayload, InspectorPanel } from './components/InspectorPanel';
import { RackFinderPanel } from './components/RackFinderPanel';
import { StationHealthIcon, StationMonitorPanel, StationTypeIcon } from './components/StationMonitorPanel';
import { ManualControlPanel, ManualControlSnapshot } from './components/ManualControlPanel';
import { InventoryView, OrdersView } from './components/InventoryOrdersViews';
import { RackLoadingView } from './components/RackLoadingView';
import { StrategyLabView } from './components/StrategyLabView';
import { ExperimentRunOptions } from './components/ExperimentPanel';
import { AnalyticsView } from './components/AnalyticsView';
import { DiagnosticsView } from './components/DiagnosticsView';
import { SettingsView } from './components/SettingsView';
import { GuideModal } from './components/GuideModal';
import { LandingPage } from './components/LandingPage';
import { CaseStudyPage } from './components/CaseStudyPage';
import { HowToPage } from './components/HowToPage';
import { DemoMetrics, GuidedDemoOverlay } from './components/GuidedDemoOverlay';
import { DelayAnalyzerView } from './components/DelayAnalyzerView';
import { SafetyPanel } from './components/SafetyPanel';
import { DataExportView } from './components/DataExportView';
import { Sparkline } from './components/Sparkline';
import { DIAGNOSTIC_TEST_DEFS, runDiagnosticTestById } from './sim/diagnostics';
import { BUILTIN_BUNDLES, cloneBundle } from './sim/strategies';
import {
  BulkTaskProposal,
  CompactFloorSnapshot,
  ComparisonRunResult,
  ControlMode,
  DEFAULT_CONFIG,
  DashboardSummary,
  DelayAnalysisResult,
  EndOfRunReport,
  EventLogEntry,
  ExportDatasetBundle,
  HealthStatus,
  ManualTaskType,
  OrderEntity,
  PriorityLevel,
  ROBOT_STATES,
  ROBOT_STATE_META,
  RackFillCheckResult,
  RackFinderItem,
  RackLoadItem,
  RackTableRow,
  RouteStop,
  STATION_HEALTH_META,
  STATION_TYPE_META,
  SafetyStateSnapshot,
  SimConfig,
  SkuInventoryRow,
  StationHealthState,
  StationKind,
  StationMonitorRow,
  StowRuleId,
  StrategyBundle,
  StrategyExperimentReport,
  TaskSuggestion,
  TestCaseResult,
} from './sim/types';
import { fmtClock, fmtDuration } from './utils/format';

type TabId =
  | 'floor'
  | 'inventory'
  | 'orders'
  | 'rack_loading'
  | 'strategy'
  | 'delay'
  | 'safety'
  | 'export'
  | 'analytics'
  | 'diagnostics'
  | 'case_study'
  | 'how_to'
  | 'settings';

const SPEEDS = [1, 5, 20, 100] as const;

export default function App() {
  const [page, setPage] = useState<'landing' | 'app'>('landing');
  const [tab, setTab] = useState<TabId>('floor');
  const [guideOpen, setGuideOpen] = useState(false);
  const [slowDeviceNotice, setSlowDeviceNotice] = useState<string | null>(null);

  // Simulation controls & state
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [config, setConfig] = useState<SimConfig>(DEFAULT_CONFIG);
  const [activeStrategy, setActiveStrategy] = useState<StrategyBundle>(() =>
    cloneBundle(BUILTIN_BUNDLES[0]),
  );
  const [savedBundles, setSavedBundles] = useState<StrategyBundle[]>(() => {
    try {
      const raw = localStorage.getItem('wfs_saved_strategies_v1');
      if (raw) return JSON.parse(raw) as StrategyBundle[];
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [mapMeta, setMapMeta] = useState<MapMetaPayload | null>(null);
  const snapshotRef = useRef<CompactFloorSnapshot | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [fps, setFps] = useState(0);

  // Layers & inspection
  const [layers, setLayers] = useState<FloorLayers>({
    heatmap: false,
    routes: true,
    priority: false,
    lanes: true,
  });
  const [selectedEntity, setSelectedEntity] = useState<{
    kind: 'robot' | 'rack' | 'station';
    id: string;
  } | null>(null);
  const [inspected, setInspected] = useState<InspectedPayload | null>(null);

  // Rack Finder, Station Monitor & Manual Control state
  const [rackFinderOpen, setRackFinderOpen] = useState(true);
  const [leftPanelTab, setLeftPanelTab] = useState<'racks' | 'stations'>('stations');
  const [rackFinderItems, setRackFinderItems] = useState<RackFinderItem[]>([]);
  const [stationRows, setStationRows] = useState<StationMonitorRow[]>([]);
  const [lastSelectedRackId, setLastSelectedRackId] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSnapshot, setManualSnapshot] = useState<ManualControlSnapshot | null>(null);
  const [fillCheck, setFillCheck] = useState<RackFillCheckResult | null>(null);
  const [suggestion, setSuggestion] = useState<TaskSuggestion | null>(null);
  const [bulkProposals, setBulkProposals] = useState<BulkTaskProposal[] | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ x: number; y: number; seq: number } | null>(null);
  const [routeStops, setRouteStops] = useState<RouteStop[]>([]);
  const [pickStopMode, setPickStopMode] = useState(false);
  const [routePreviewMeta, setRoutePreviewMeta] = useState<{
    etaSec: number;
    steps: number;
    ok: boolean;
    reason?: string;
  } | null>(null);

  // Data tables
  const [skuRows, setSkuRows] = useState<SkuInventoryRow[]>([]);
  const [orders, setOrders] = useState<OrderEntity[]>([]);
  const [rackRows, setRackRows] = useState<RackTableRow[]>([]);
  const [events, setEvents] = useState<EventLogEntry[]>([]);
  const [dockQueue, setDockQueue] = useState<RackLoadItem[]>([]);
  const [report, setReport] = useState<EndOfRunReport | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [rackLoadingTarget, setRackLoadingTarget] = useState<any | null>(null);
  const [manualPlaceFeedback, setManualPlaceFeedback] = useState<{
    ok: boolean;
    reason?: string;
  } | null>(null);

  // Comparison, 10-Seed Experiment & Diagnostics
  const [comparisonResults, setComparisonResults] = useState<ComparisonRunResult[]>([]);
  const [comparisonRunning, setComparisonRunning] = useState(false);
  const [comparisonProgressText, setComparisonProgressText] = useState('');

  const [experimentReport, setExperimentReport] = useState<StrategyExperimentReport | null>(null);
  const [experimentRunning, setExperimentRunning] = useState(false);
  const [experimentDone, setExperimentDone] = useState(0);
  const [experimentTotal, setExperimentTotal] = useState(30);
  const [experimentProgressText, setExperimentProgressText] = useState('');
  const experimentWorkerRef = useRef<Worker | null>(null);

  // Delay Analyzer, Safety, Export state
  const [delayAnalysis, setDelayAnalysis] = useState<DelayAnalysisResult | null>(null);
  const [safetyState, setSafetyState] = useState<SafetyStateSnapshot | null>(null);
  const [exportBundle, setExportBundle] = useState<ExportDatasetBundle | null>(null);

  // Guided Demo state (saves & restores user settings on Exit)
  const [demoActive, setDemoActive] = useState(false);
  const [demoStep, setDemoStep] = useState(0);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoFifoMetrics, setDemoFifoMetrics] = useState<DemoMetrics | null>(null);
  const [demoCutoffMetrics, setDemoCutoffMetrics] = useState<DemoMetrics | null>(null);
  const demoBackupRef = useRef<{
    config: SimConfig;
    strategy: StrategyBundle;
    running: boolean;
    speed: number;
  } | null>(null);
  const summaryRef = useRef<DashboardSummary | null>(null);
  summaryRef.current = summary;

  const [testResults, setTestResults] = useState<TestCaseResult[]>(() =>
    DIAGNOSTIC_TEST_DEFS.map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      status: 'Not run',
      expected: '',
      actual: '',
      durationMs: 0,
      seed: 133742,
    })),
  );
  const [testsRunning, setTestsRunning] = useState(false);
  const [errorLog, setErrorLog] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const simWorkerRef = useRef<Worker | null>(null);
  const testWorkerRef = useRef<Worker | null>(null);
  const workerRestartsRef = useRef(0);
  const selectedEntityRef = useRef(selectedEntity);
  selectedEntityRef.current = selectedEntity;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  const appendError = useCallback((msg: string) => {
    setErrorLog((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 100));
  }, []);

  // Spawn & supervise live simulation Web Worker (with automatic crash restart)
  const spawnSimWorker = useCallback(() => {
    if (simWorkerRef.current) {
      simWorkerRef.current.terminate();
      simWorkerRef.current = null;
    }
    const w = new Worker(new URL('./workers/sim.worker.ts', import.meta.url), {
      type: 'module',
    });
    w.onmessage = (ev: MessageEvent) => {
      const { type, payload } = ev.data as { type: string; payload: unknown };
      if (type === 'MAP_META') {
        const meta = payload as MapMetaPayload & { config: SimConfig; strategy: StrategyBundle };
        setMapMeta(meta);
        setConfig(meta.config);
        setActiveStrategy(meta.strategy);
      } else if (type === 'SNAPSHOT') {
        snapshotRef.current = payload as CompactFloorSnapshot;
      } else if (type === 'SUMMARY') {
        setSummary(payload as DashboardSummary);
      } else if (type === 'INSPECT_RESULT') {
        const res = payload as InspectedPayload;
        setInspected(res);
        if (res.kind === 'rack') setRackLoadingTarget(res.data);
      } else if (type === 'DATA_INVENTORY') {
        setSkuRows(payload as SkuInventoryRow[]);
      } else if (type === 'DATA_ORDERS') {
        setOrders(payload as OrderEntity[]);
      } else if (type === 'DATA_RACKS') {
        const p = payload as { rows: RackTableRow[] };
        setRackRows(p.rows);
      } else if (type === 'DATA_EVENTS') {
        setEvents(payload as EventLogEntry[]);
      } else if (type === 'DATA_DOCK_QUEUE') {
        setDockQueue(payload as RackLoadItem[]);
      } else if (type === 'DATA_REPORT') {
        setReport(payload as EndOfRunReport);
      } else if (type === 'MANUAL_PLACE_RESULT') {
        setManualPlaceFeedback(payload as { ok: boolean; reason?: string });
      } else if (type === 'DATA_RACK_FINDER') {
        setRackFinderItems(payload as RackFinderItem[]);
      } else if (type === 'DATA_STATION_MONITOR') {
        setStationRows(payload as StationMonitorRow[]);
      } else if (type === 'DATA_MANUAL_SNAPSHOT') {
        setManualSnapshot(payload as ManualControlSnapshot);
      } else if (type === 'FILL_CHECK_RESULT') {
        setFillCheck(payload as RackFillCheckResult | null);
      } else if (type === 'SUGGEST_TASK_RESULT') {
        setSuggestion(payload as TaskSuggestion | null);
      } else if (type === 'BULK_PREVIEW_RESULT') {
        setBulkProposals(payload as BulkTaskProposal[]);
      } else if (type === 'MULTI_STOP_PREVIEW_RESULT') {
        const res = payload as { path: number[]; etaSec: number; ok: boolean; reason?: string };
        setRoutePreviewMeta({
          etaSec: res.etaSec,
          steps: res.path.length,
          ok: res.ok,
          reason: res.reason,
        });
      } else if (type === 'DATA_SAFETY_STATE') {
        setSafetyState(payload as SafetyStateSnapshot);
      } else if (type === 'DATA_DELAY_ANALYSIS') {
        setDelayAnalysis(payload as DelayAnalysisResult);
      } else if (type === 'DATA_EXPORT_BUNDLE') {
        setExportBundle(payload as ExportDatasetBundle);
      } else if (type === 'COMMAND_RESULT') {
        const res = payload as { ok: boolean; action?: string; message?: string; reason?: string };
        if (res.message) showToast(res.message);
        else if (!res.ok) showToast(`Rejected (${res.action ?? 'command'}): ${res.reason ?? 'invalid'}`);
        else if (res.reason) showToast(res.reason);
        else if (res.action) showToast(`${res.action} completed.`);
      } else if (type === 'TOAST') {
        showToast((payload as { message: string }).message);
      } else if (type === 'WORKER_ERROR') {
        const msg = (payload as { message: string }).message;
        appendError(`Simulation worker error: ${msg}`);
        showToast(`Worker error recovered: ${msg}`);
      }
    };
    w.onerror = (err) => {
      workerRestartsRef.current += 1;
      appendError(
        `Simulation worker crashed (${err.message || 'unknown'}). Auto-restarting (#${workerRestartsRef.current})…`,
      );
      showToast('Simulation worker crashed — restarted automatically.');
      setTimeout(() => spawnSimWorker(), 400);
    };
    simWorkerRef.current = w;
    w.postMessage({ type: 'INIT' });
    w.postMessage({ type: 'SET_RUNNING', payload: { running } });
    w.postMessage({ type: 'SET_SPEED', payload: { speed } });
    // Load initial rack for Rack Loading view
    w.postMessage({ type: 'INSPECT', payload: { kind: 'rack', id: 'R-0001' } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appendError, showToast]);

  useEffect(() => {
    spawnSimWorker();
    // Gentle low-end device check: scale default fleet to 400 robots if hardware looks constrained
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 8 : 8;
    const mem = typeof navigator !== 'undefined' ? (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8 : 8;
    if (cores <= 4 || mem <= 4) {
      setSlowDeviceNotice(
        `Detected constrained device (${cores} cores / ${mem} GB RAM): scaled default robot fleet to 400 for smooth rendering. You can raise it up to 2,000 in Settings.`,
      );
      setTimeout(() => {
        simWorkerRef.current?.postMessage({
          type: 'RESET',
          payload: { config: { ...DEFAULT_CONFIG, robotCount: 400 }, autoPlay: true },
        });
      }, 250);
    }
    return () => {
      simWorkerRef.current?.terminate();
      testWorkerRef.current?.terminate();
      experimentWorkerRef.current?.terminate();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll Delay Analyzer / Safety / Export when active tab matches
  useEffect(() => {
    if (page !== 'app') return;
    if (tab === 'delay') {
      simWorkerRef.current?.postMessage({ type: 'REQUEST_DELAY_ANALYSIS' });
      const id = setInterval(() => simWorkerRef.current?.postMessage({ type: 'REQUEST_DELAY_ANALYSIS' }), 2000);
      return () => clearInterval(id);
    }
    if (tab === 'safety') {
      simWorkerRef.current?.postMessage({ type: 'REQUEST_SAFETY_STATE' });
      simWorkerRef.current?.postMessage({ type: 'REQUEST_STATION_MONITOR' });
      const id = setInterval(() => simWorkerRef.current?.postMessage({ type: 'REQUEST_SAFETY_STATE' }), 2000);
      return () => clearInterval(id);
    }
    if (tab === 'export') {
      simWorkerRef.current?.postMessage({ type: 'REQUEST_EXPORT_BUNDLE' });
    }
  }, [tab, page]);

  // Poll inspected entity details gently while open
  useEffect(() => {
    if (!selectedEntity) {
      setInspected(null);
      simWorkerRef.current?.postMessage({ type: 'SELECT_ROBOT', payload: { robotId: null } });
      simWorkerRef.current?.postMessage({ type: 'SET_HIGHLIGHTED_RACK', payload: { rackId: null } });
      simWorkerRef.current?.postMessage({ type: 'SET_HIGHLIGHTED_STATION', payload: { stationId: null } });
      return;
    }
    if (selectedEntity.kind === 'rack') {
      setLastSelectedRackId(selectedEntity.id);
    }
    simWorkerRef.current?.postMessage({
      type: 'SELECT_ROBOT',
      payload: { robotId: selectedEntity.kind === 'robot' ? selectedEntity.id : null },
    });
    simWorkerRef.current?.postMessage({
      type: 'SET_HIGHLIGHTED_RACK',
      payload: { rackId: selectedEntity.kind === 'rack' ? selectedEntity.id : null },
    });
    simWorkerRef.current?.postMessage({
      type: 'SET_HIGHLIGHTED_STATION',
      payload: { stationId: selectedEntity.kind === 'station' ? selectedEntity.id : null },
    });
    simWorkerRef.current?.postMessage({ type: 'INSPECT', payload: selectedEntity });
    const id = setInterval(() => {
      if (selectedEntityRef.current) {
        simWorkerRef.current?.postMessage({
          type: 'INSPECT',
          payload: selectedEntityRef.current,
        });
      }
    }, 600);
    return () => clearInterval(id);
  }, [selectedEntity]);

  // Poll Rack Finder, Station Monitor & Manual Control snapshot gently on Live Floor
  useEffect(() => {
    if (tab !== 'floor') return;
    const req = () => {
      simWorkerRef.current?.postMessage({ type: 'REQUEST_RACK_FINDER' });
      simWorkerRef.current?.postMessage({ type: 'REQUEST_STATION_MONITOR' });
      simWorkerRef.current?.postMessage({ type: 'REQUEST_MANUAL_SNAPSHOT' });
    };
    const t0 = setTimeout(req, 350);
    const id = setInterval(req, 1200);
    return () => {
      clearTimeout(t0);
      clearInterval(id);
    };
  }, [tab]);

  // Arrow-key driving for selected robot when on Live Floor
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (tab !== 'floor') return;
      const sel = selectedEntityRef.current;
      if (!sel || sel.kind !== 'robot') return;
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowUp') dy = -1;
      else if (e.key === 'ArrowDown') dy = 1;
      else if (e.key === 'ArrowLeft') dx = -1;
      else if (e.key === 'ArrowRight') dx = 1;
      else return;
      e.preventDefault();
      simWorkerRef.current?.postMessage({
        type: 'DRIVE_ROBOT_STEP',
        payload: { robotId: sel.id, dx, dy },
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab]);

  // Refresh relevant table when switching tabs
  useEffect(() => {
    const w = simWorkerRef.current;
    if (!w) return;
    if (tab === 'inventory') w.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'inventory' } });
    if (tab === 'orders') w.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'orders' } });
    if (tab === 'rack_loading') {
      w.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'dock_queue' } });
      if (!rackLoadingTarget) w.postMessage({ type: 'INSPECT', payload: { kind: 'rack', id: 'R-0001' } });
    }
    if (tab === 'analytics') {
      w.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'racks' } });
      w.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'events' } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Diagnostics Test Worker runner
  const runTests = useCallback(
    async (full: boolean) => {
      if (testsRunning) return;
      setTestsRunning(true);
      const ids = full
        ? DIAGNOSTIC_TEST_DEFS.map((d) => d.id)
        : DIAGNOSTIC_TEST_DEFS.filter((d) => d.quick).map((d) => d.id);

      setTestResults((prev) =>
        prev.map((t) =>
          ids.includes(t.id) ? { ...t, status: 'Running', actual: 'Queued…', error: undefined } : t,
        ),
      );

      if (testWorkerRef.current) testWorkerRef.current.terminate();
      const tw = new Worker(new URL('./workers/test.worker.ts', import.meta.url), {
        type: 'module',
      });
      testWorkerRef.current = tw;

      tw.onmessage = async (ev: MessageEvent) => {
        const { type, payload } = ev.data as { type: string; payload: unknown };
        if (type === 'TEST_UPDATE') {
          const res = payload as TestCaseResult;
          setTestResults((prev) => prev.map((t) => (t.id === res.id ? res : t)));
        } else if (type === 'TESTS_DONE') {
          if (full) {
            // Run Test 8 directly on main thread so it can spawn the isolated Blob sandbox worker
            const res8 = await runDiagnosticTestById('sandbox_fallback', 133742);
            setTestResults((prev) => prev.map((t) => (t.id === res8.id ? res8 : t)));
          }
          setTestsRunning(false);
        } else if (type === 'COMPARISON_PROGRESS') {
          const p = payload as { index: number; total: number; name: string };
          setComparisonProgressText(`Running ${p.index + 1}/${p.total}: ${p.name}…`);
        } else if (type === 'COMPARISON_DONE') {
          setComparisonResults(payload as ComparisonRunResult[]);
          setComparisonRunning(false);
          setComparisonProgressText('');
        }
      };

      tw.onerror = (err) => {
        appendError(`Test worker error: ${err.message}`);
        setTestsRunning(false);
        setComparisonRunning(false);
      };

      tw.postMessage({ type: 'RUN_TESTS', payload: { testIds: ids, seed: 133742 } });
    },
    [testsRunning, appendError],
  );

  // Automatic quick self-test shortly after startup
  useEffect(() => {
    const timer = setTimeout(() => {
      runTests(false);
    }, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRunComparison = (bundles: StrategyBundle[]) => {
    if (comparisonRunning || bundles.length < 2) return;
    setComparisonRunning(true);
    setComparisonResults([]);
    setComparisonProgressText(`Starting ${bundles.length} headless runs…`);
    const cw = new Worker(new URL('./workers/test.worker.ts', import.meta.url), {
      type: 'module',
    });
    cw.onmessage = (ev: MessageEvent) => {
      const { type, payload } = ev.data as { type: string; payload: unknown };
      if (type === 'COMPARISON_PROGRESS') {
        const p = payload as { index: number; total: number; name: string };
        setComparisonProgressText(`Running ${p.index + 1}/${p.total}: ${p.name}…`);
      } else if (type === 'COMPARISON_DONE') {
        setComparisonResults(payload as ComparisonRunResult[]);
        setComparisonRunning(false);
        setComparisonProgressText('');
        cw.terminate();
      }
    };
    cw.onerror = (err) => {
      appendError(`Comparison worker error: ${err.message}`);
      setComparisonRunning(false);
      cw.terminate();
    };
    cw.postMessage({
      type: 'RUN_COMPARISON',
      payload: {
        config: {
          ...config,
          robotCount: Math.min(400, config.robotCount),
          rackCount: Math.min(600, config.rackCount),
          skuCount: Math.min(200, config.skuCount),
          truckDispatchIntervalSec: 60,
        },
        bundles,
        ticks: 1200,
      },
    });
  };

  const handleRunExperiment10 = (opts: ExperimentRunOptions) => {
    if (experimentRunning) return;
    setExperimentRunning(true);
    setExperimentDone(0);
    setExperimentTotal(30);
    setExperimentProgressText(`Starting ${opts.label}…`);
    const ew = new Worker(new URL('./workers/test.worker.ts', import.meta.url), {
      type: 'module',
    });
    experimentWorkerRef.current = ew;
    ew.onmessage = (ev: MessageEvent) => {
      const { type, payload } = ev.data as { type: string; payload: unknown };
      if (type === 'EXPERIMENT_PROGRESS') {
        const p = payload as { done: number; total: number; seed: number; strategyName: string };
        setExperimentDone(p.done);
        setExperimentTotal(p.total);
        setExperimentProgressText(`Seed ${p.seed} · ${p.strategyName} (${p.done + 1}/${p.total})`);
      } else if (type === 'EXPERIMENT_DONE') {
        setExperimentReport(payload as StrategyExperimentReport);
        setExperimentDone(30);
        setExperimentRunning(false);
        setExperimentProgressText('');
        showToast('10-seed experiment completed — Case Study updated with measured results.');
        ew.terminate();
        experimentWorkerRef.current = null;
      } else if (type === 'EXPERIMENT_CANCELLED') {
        setExperimentRunning(false);
        setExperimentProgressText('');
        showToast('Experiment cancelled.');
        ew.terminate();
        experimentWorkerRef.current = null;
      }
    };
    ew.onerror = (err) => {
      appendError(`Experiment worker error: ${err.message}`);
      setExperimentRunning(false);
      ew.terminate();
      experimentWorkerRef.current = null;
    };
    ew.postMessage({
      type: 'RUN_EXPERIMENT_10',
      payload: {
        config: {
          ...config,
          scenarioId: opts.scenarioId,
          cutoffProfile: opts.cutoffProfile,
          robotCount: 160,
          rackCount: 280,
          skuCount: 120,
          inboundStations: 8,
          pickStations: 12,
          outboundDocks: 4,
          orderArrivalRatePerMin: 36,
          inboundArrivalIntervalSec: 20,
          truckDispatchIntervalSec: 60,
          sameDayShare: 0.28,
          expeditedShare: 0.4,
          workerPickSec: 2.0,
        },
        ticksPerRun: opts.ticksPerRun,
        warmupTicks: opts.warmupTicks,
        label: opts.label,
      },
    });
  };

  const handleCancelExperiment10 = () => {
    experimentWorkerRef.current?.postMessage({ type: 'CANCEL_EXPERIMENT' });
  };

  // ==================== GUIDED DEMO CONTROLLER (Holiday Peak, Fixed Seed 420026) ====================
  const captureDemoMetrics = (strategyName: string): DemoMetrics => {
    const s = summaryRef.current;
    const shipped = s?.ordersShipped ?? 0;
    const late = s?.ordersLate ?? 0;
    return {
      strategyName,
      simTimeSec: s?.simTimeSec ?? 0,
      shippedPerHour: s?.shippedPerHour ?? 0,
      ordersShipped: shipped,
      avgRackTripSec: s?.rackTimeSummary.avgTotalSec ?? 0,
      p95RackTripSec: s?.rackTimeSummary.p95TotalSec ?? 0,
      bottleneckName: s?.bottleneck.name ?? 'Evaluating',
      bottleneckUtilPct: s?.bottleneck.utilizationPct ?? 0,
      onTimePct: shipped > 0 ? Math.max(0, ((shipped - late) / shipped) * 100) : 100,
    };
  };

  const demoConfig: SimConfig = {
    ...DEFAULT_CONFIG,
    seed: 420026,
    scenarioId: 'holiday_peak',
    robotCount: 180,
    rackCount: 300,
    skuCount: 120,
    inboundStations: 8,
    pickStations: 12,
    outboundDocks: 4,
    orderArrivalRatePerMin: 36,
    inboundArrivalIntervalSec: 20,
    truckDispatchIntervalSec: 60,
    sameDayShare: 0.3,
    expeditedShare: 0.38,
    workerPickSec: 2.0,
  };

  const waitForSimSample = (durationMs: number, strategyName: string, onDone: (m: DemoMetrics) => void) => {
    setDemoBusy(true);
    setTimeout(() => {
      setDemoBusy(false);
      onDone(captureDemoMetrics(strategyName));
    }, durationMs);
  };

  const startGuidedDemo = () => {
    if (!demoActive) {
      demoBackupRef.current = {
        config: { ...config },
        strategy: cloneBundle(activeStrategy),
        running,
        speed,
      };
    }
    setPage('app');
    setTab('floor');
    setDemoActive(true);
    setDemoStep(0);
    setDemoFifoMetrics(null);
    setDemoCutoffMetrics(null);
  };

  const runDemoStep = (nextStep: number) => {
    setDemoStep(nextStep);
    if (nextStep === 1) {
      const fifo = cloneBundle(BUILTIN_BUNDLES.find((b) => b.id === 'fifo_baseline')!);
      simWorkerRef.current?.postMessage({ type: 'RESET', payload: { config: demoConfig, strategy: fifo, autoPlay: true } });
      simWorkerRef.current?.postMessage({ type: 'SET_SPEED', payload: { speed: 20 } });
      setSpeed(20);
      setRunning(true);
      waitForSimSample(3200, 'FIFO', (m) => setDemoFifoMetrics(m));
    } else if (nextStep === 2) {
      if (!demoFifoMetrics) setDemoFifoMetrics(captureDemoMetrics('FIFO'));
      setLayers((prev) => ({ ...prev, heatmap: true }));
      const pk = stationRows.find((s) => s.kind === 'pick' && s.health !== 'idle') ?? stationRows[0];
      if (pk) {
        setSelectedEntity({ kind: 'station', id: pk.id });
        setFocusTarget({ x: pk.x, y: pk.y, seq: Date.now() });
      }
    } else if (nextStep === 3) {
      const cutoff = cloneBundle(BUILTIN_BUNDLES.find((b) => b.id === 'cutoff_first')!);
      simWorkerRef.current?.postMessage({ type: 'RESET', payload: { config: demoConfig, strategy: cutoff, autoPlay: true } });
      simWorkerRef.current?.postMessage({ type: 'SET_SPEED', payload: { speed: 20 } });
      setSpeed(20);
      setRunning(true);
      waitForSimSample(3200, 'Earliest Cut-Off', (m) => setDemoCutoffMetrics(m));
    } else if (nextStep === 4) {
      if (!demoCutoffMetrics) setDemoCutoffMetrics(captureDemoMetrics('Earliest Cut-Off'));
    }
  };

  const exitGuidedDemo = () => {
    setDemoActive(false);
    setDemoBusy(false);
    const bak = demoBackupRef.current;
    if (bak) {
      simWorkerRef.current?.postMessage({
        type: 'RESET',
        payload: { config: bak.config, strategy: bak.strategy, autoPlay: bak.running },
      });
      simWorkerRef.current?.postMessage({ type: 'SET_SPEED', payload: { speed: bak.speed } });
      setConfig(bak.config);
      setActiveStrategy(bak.strategy);
      setRunning(bak.running);
      setSpeed(bak.speed);
      demoBackupRef.current = null;
      showToast('Exited Guided Demo — restored your settings and simulation.');
    }
  };

  // Compute overall system health status
  const health: HealthStatus = useMemo(() => {
    const failedTests = testResults.filter((t) => t.status === 'Fail').length;
    const invBroken = summary && !summary.inventory.balanced;
    const collisions = (summary?.collisionCount ?? 0) + (summary?.swapCollisionCount ?? 0);
    if (invBroken || collisions > 0 || failedTests > 0 || summary?.inventoryPausedError) {
      return 'Failing';
    }
    if (
      (summary?.stuckRobotCount ?? 0) > 0 ||
      (fps > 0 && fps < 30 && tab === 'floor') ||
      workerRestartsRef.current > 0
    ) {
      return 'Warning';
    }
    return 'Healthy';
  }, [testResults, summary, fps, tab]);

  const togglePlay = () => {
    const next = !running;
    setRunning(next);
    simWorkerRef.current?.postMessage({ type: 'SET_RUNNING', payload: { running: next } });
  };

  const changeSpeed = (s: number) => {
    setSpeed(s);
    simWorkerRef.current?.postMessage({ type: 'SET_SPEED', payload: { speed: s } });
  };

  const handleReset = (nextConfig: SimConfig = config) => {
    setConfig(nextConfig);
    setSelectedEntity(null);
    setInspected(null);
    setManualPlaceFeedback(null);
    simWorkerRef.current?.postMessage({
      type: 'RESET',
      payload: { config: nextConfig, strategy: activeStrategy, autoPlay: true },
    });
    setRunning(true);
    showToast(`Reset warehouse (seed ${nextConfig.seed}, ${nextConfig.robotCount} robots).`);
  };

  const handleSaveBundle = (bundle: StrategyBundle) => {
    setSavedBundles((prev) => {
      const next = [bundle, ...prev.filter((b) => b.id !== bundle.id)].slice(0, 20);
      try {
        localStorage.setItem('wfs_saved_strategies_v1', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    showToast(`Saved strategy "${bundle.name}".`);
  };

  const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'floor', label: 'Live Floor', icon: <LayoutGrid className="h-3.5 w-3.5" /> },
    { id: 'delay', label: 'Delay Analyzer', icon: <Clock3 className="h-3.5 w-3.5" /> },
    { id: 'safety', label: 'Safety', icon: <ShieldAlert className="h-3.5 w-3.5" /> },
    { id: 'strategy', label: 'Strategy Lab', icon: <FlaskConical className="h-3.5 w-3.5" /> },
    { id: 'export', label: 'Data Export', icon: <Download className="h-3.5 w-3.5" /> },
    { id: 'inventory', label: 'Inventory', icon: <Box className="h-3.5 w-3.5" /> },
    { id: 'orders', label: 'Orders', icon: <ClipboardList className="h-3.5 w-3.5" /> },
    { id: 'rack_loading', label: 'Rack Loading', icon: <Cpu className="h-3.5 w-3.5" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: 'case_study', label: 'Case Study', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'how_to', label: 'How To', icon: <HelpCircle className="h-3.5 w-3.5" /> },
    { id: 'diagnostics', label: 'Diagnostics', icon: <Activity className="h-3.5 w-3.5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-3.5 w-3.5" /> },
  ];

  if (page === 'landing') {
    return (
      <LandingPage
        experimentReport={experimentReport}
        onStartDemo={startGuidedDemo}
        onOpenSimulator={() => {
          setPage('app');
          setTab('floor');
        }}
        onOpenCaseStudy={() => {
          setPage('app');
          setTab('case_study');
        }}
        onOpenHowTo={() => {
          setPage('app');
          setTab('how_to');
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#0b111a] text-slate-100">
      {/* Compact single-row control-room header */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-4 border-b border-[#1d2b40] bg-[#0e1623]/95 px-5 py-2.5 backdrop-blur">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setPage('landing')}
            className="flex items-center gap-1 rounded border border-[#223047] bg-[#131e30] px-2 py-1 text-xs text-slate-300 hover:bg-[#1c2b44]"
            title="Return to Landing page"
            aria-label="Home"
          >
            <Home className="h-3.5 w-3.5" />
          </button>
          <h1 className="whitespace-nowrap shrink-0 text-[15px] font-semibold tracking-tight text-slate-100">
            Warehouse Flow Simulator
          </h1>
          <button
            onClick={() => setTab('diagnostics')}
            className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded px-2 py-0.5 text-xs font-medium transition-colors ${
              health === 'Healthy'
                ? 'text-emerald-400 hover:bg-emerald-500/10'
                : health === 'Warning'
                  ? 'text-amber-400 hover:bg-amber-500/10'
                  : 'text-red-400 hover:bg-red-500/10'
            }`}
            title="Open Diagnostics"
          >
            {health === 'Healthy' ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5" />
            )}
            <span>{health}</span>
          </button>
          <span className="hidden whitespace-nowrap font-mono text-xs tabular-nums text-slate-400 lg:inline">
            {fmtClock(summary?.simTimeSec ?? 0)}
          </span>
        </div>

        {/* Playback controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={togglePlay}
            className="flex items-center gap-1.5 rounded bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {running ? 'Pause' : 'Play'}
          </button>
          <button
            onClick={() => {
              setRunning(false);
              simWorkerRef.current?.postMessage({ type: 'STEP_ONCE' });
            }}
            className="flex items-center gap-1 rounded border border-[#223047] bg-[#131e30] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1c2b44] whitespace-nowrap shrink-0"
            title="Advance one fixed simulation tick"
          >
            <StepForward className="h-3.5 w-3.5" /> Step
          </button>
          <button
            onClick={() => handleReset(config)}
            className="flex items-center gap-1 rounded border border-[#223047] bg-[#131e30] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1c2b44] whitespace-nowrap shrink-0"
            title="Reset simulation"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>

          <div className="ml-1 flex items-center gap-0.5 rounded border border-[#223047] bg-[#0b1320] p-0.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => changeSpeed(s)}
                className={`rounded px-2 py-1 font-mono text-[11px] tabular-nums transition-colors ${
                  speed === s
                    ? 'bg-[#1e324d] text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>

          <button
            onClick={startGuidedDemo}
            className="ml-1 flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-xs text-sky-300 hover:bg-sky-500/20 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" /> Demo
          </button>

          <button
            onClick={() => setGuideOpen(true)}
            className="flex items-center gap-1 rounded border border-[#223047] bg-[#131e30] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1c2b44] whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5" /> Guide
          </button>
        </div>
      </header>

      {/* Secondary navigation tabs */}
      <nav className="flex items-center gap-1 overflow-x-auto border-b border-[#1d2b40] bg-[#0c1420] px-5">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === t.id
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </nav>

      {/* Critical inventory error pause banner */}
      {summary?.inventoryPausedError && (
        <div className="flex items-center justify-between gap-4 border-b border-red-500/40 bg-red-950/70 px-5 py-2.5 text-xs text-red-200">
          <span>{summary.inventoryPausedError}</span>
          <button
            onClick={() => handleReset(config)}
            className="shrink-0 rounded bg-red-500 px-3 py-1 font-semibold text-white hover:bg-red-400"
          >
            Reset Clean State
          </button>
        </div>
      )}

      {/* Slow-device robot count notice */}
      {slowDeviceNotice && (
        <div className="flex items-center justify-between gap-4 border-b border-amber-500/30 bg-amber-950/30 px-5 py-2 text-xs text-amber-200">
          <span>{slowDeviceNotice}</span>
          <button
            onClick={() => setSlowDeviceNotice(null)}
            className="shrink-0 rounded border border-amber-500/40 px-2 py-0.5 text-[11px] hover:bg-amber-900/40"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Simple mobile summary view on phones */}
      <div className="grid grid-cols-2 gap-2 border-b border-[#1d2b40] bg-[#0e1623] p-3 text-xs md:hidden">
        <div className="rounded border border-[#223047] bg-[#0b1320] p-2.5">
          <div className="text-[10px] text-slate-400">Shipped u/hr</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-sky-300">
            {(summary?.shippedPerHour ?? 0).toFixed(0)}
          </div>
        </div>
        <div className="rounded border border-[#223047] bg-[#0b1320] p-2.5">
          <div className="text-[10px] text-slate-400">Avg Rack Trip</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-slate-100">
            {fmtDuration(summary?.rackTimeSummary.avgTotalSec ?? 0)}
          </div>
        </div>
        <div className="rounded border border-[#223047] bg-[#0b1320] p-2.5">
          <div className="text-[10px] text-slate-400">Orders Shipped</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-emerald-400">
            {summary?.ordersShipped ?? 0}
          </div>
        </div>
        <div className="rounded border border-[#223047] bg-[#0b1320] p-2.5">
          <div className="text-[10px] text-slate-400">Bottleneck</div>
          <div className="truncate font-medium text-amber-300">
            {summary?.bottleneck.name ?? 'Evaluating…'}
          </div>
        </div>
      </div>

      {/* Main workspace viewport */}
      <main className="flex-1 p-4 md:p-5">
        {tab === 'floor' && (
          <div className="flex min-h-[calc(100vh-146px)] flex-col gap-3">
            {/* Compact live KPI + layer bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#223047] bg-[#101928] px-4 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono tabular-nums">
                <span>
                  <span className="font-sans text-slate-400">Robots: </span>
                  <span className="text-slate-100">{config.robotCount}</span>
                </span>
                <span>
                  <span className="font-sans text-slate-400">Orders Shipped: </span>
                  <span className="text-emerald-400">{summary?.ordersShipped ?? 0}</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <span>
                    <span className="font-sans text-slate-400">Units/hr: </span>
                    <span className="text-sky-300">{(summary?.shippedPerHour ?? 0).toFixed(0)}</span>
                  </span>
                  <Sparkline
                    label="Shipped u/hr"
                    values={(summary?.history ?? []).map((h) => h.shippedPerHr)}
                    width={64}
                    height={18}
                    color="#38bdf8"
                  />
                </span>
                <span className="inline-flex items-center gap-2">
                  <span>
                    <span className="font-sans text-slate-400">Avg Trip: </span>
                    <span className="text-slate-100">{fmtDuration(summary?.rackTimeSummary.avgTotalSec ?? 0)}</span>
                  </span>
                  <Sparkline
                    label="Avg Rack Trip"
                    values={(summary?.history ?? []).map((h) => h.avgRackTripSec ?? 0)}
                    width={54}
                    height={18}
                    color="#a78bfa"
                    lowerIsBetter
                    format={(v) => `${v.toFixed(0)}s`}
                  />
                </span>
                <span>
                  <span className="font-sans text-slate-400">Inventory: </span>
                  <span className={summary?.inventory.balanced ? 'text-emerald-400' : 'text-red-400'}>
                    {summary?.inventory.balanced ? 'Balanced' : 'Error'}
                  </span>
                </span>
                <span>
                  <span className="font-sans text-slate-400">Mode: </span>
                  <span className={`capitalize ${
                    (manualSnapshot?.controlMode ?? 'automatic') === 'manual'
                      ? 'text-amber-300'
                      : 'text-sky-300'
                  }`}>
                    {manualSnapshot?.controlMode ?? 'automatic'}
                  </span>
                </span>
                {manualSnapshot?.emergencyStopAll && (
                  <span className="font-sans font-semibold text-red-400">E-STOP ALL</span>
                )}
                <span className="text-slate-400">{fps} fps</span>
              </div>

              {/* Layer toggles */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {(
                  [
                    ['heatmap', 'Heatmap'],
                    ['routes', 'Routes'],
                    ['priority', 'Priority'],
                    ['lanes', 'Lane Arrows'],
                  ] as [keyof FloorLayers, string][]
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    onClick={() => setLayers((prev) => ({ ...prev, [k]: !prev[k] }))}
                    className={`rounded border px-2.5 py-1 transition-colors ${
                      layers[k]
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                        : 'border-[#223047] bg-[#0b1320] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Left collapsible drawer: Stations | Racks + Live Canvas + Right Inspector */}
            <div className="flex h-[540px] min-h-[460px] flex-1 flex-col gap-3 lg:flex-row">
              <div className={`shrink-0 ${rackFinderOpen ? 'h-72 w-full lg:h-full lg:w-[280px]' : 'h-auto w-full lg:h-full lg:w-10'}`}>
                {!rackFinderOpen ? (
                  <div className="flex h-full flex-col items-center gap-2 rounded-md border border-[#223047] bg-[#101928] py-2.5">
                    <button
                      onClick={() => {
                        setLeftPanelTab('stations');
                        setRackFinderOpen(true);
                      }}
                      className="rounded px-1 py-1 text-[10px] font-semibold text-purple-300 hover:bg-[#1e2c42]"
                      title="Open Station Monitor"
                      style={{ writingMode: 'vertical-rl' }}
                    >
                      STATIONS
                    </button>
                    <button
                      onClick={() => {
                        setLeftPanelTab('racks');
                        setRackFinderOpen(true);
                      }}
                      className="rounded px-1 py-1 text-[10px] font-semibold text-sky-300 hover:bg-[#1e2c42]"
                      title="Open Rack Finder"
                      style={{ writingMode: 'vertical-rl' }}
                    >
                      RACKS
                    </button>
                  </div>
                ) : (
                  <div className="flex h-full flex-col overflow-hidden rounded-md border border-[#223047] bg-[#101928]">
                    <div className="flex items-center justify-between border-b border-[#1d2b40] bg-[#0c1420] px-2 py-1">
                      <div className="flex items-center gap-1 text-[11px]">
                        <button
                          onClick={() => setLeftPanelTab('stations')}
                          className={`rounded px-2 py-1 font-medium transition-colors ${
                            leftPanelTab === 'stations'
                              ? 'bg-[#1a2942] text-slate-100'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Stations
                          {stationRows.filter((s) => s.health === 'problem').length > 0 && (
                            <span className="ml-1 font-mono text-[10px] text-red-400">
                              ({stationRows.filter((s) => s.health === 'problem').length})
                            </span>
                          )}
                        </button>
                        <button
                          onClick={() => setLeftPanelTab('racks')}
                          className={`rounded px-2 py-1 font-medium transition-colors ${
                            leftPanelTab === 'racks'
                              ? 'bg-[#1a2942] text-slate-100'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Racks
                        </button>
                      </div>
                      <button
                        onClick={() => setRackFinderOpen(false)}
                        className="rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-[#1e2c42] hover:text-white"
                        title="Collapse panel"
                      >
                        Hide
                      </button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-hidden">
                      {leftPanelTab === 'stations' ? (
                        <StationMonitorPanel
                          items={stationRows}
                          selectedStationId={selectedEntity?.kind === 'station' ? selectedEntity.id : null}
                          onSelectStation={(st) => {
                            setFillCheck(null);
                            setSuggestion(null);
                            setSelectedEntity({ kind: 'station', id: st.id });
                            setFocusTarget((prev) => ({ x: st.x, y: st.y, seq: (prev?.seq ?? 0) + 1 }));
                            simWorkerRef.current?.postMessage({ type: 'SET_HIGHLIGHTED_STATION', payload: { stationId: st.id } });
                          }}
                          onRefresh={() => simWorkerRef.current?.postMessage({ type: 'REQUEST_STATION_MONITOR' })}
                        />
                      ) : (
                        <RackFinderPanel
                          open={true}
                          onToggleOpen={() => setRackFinderOpen(false)}
                          items={rackFinderItems}
                          selectedRackId={selectedEntity?.kind === 'rack' ? selectedEntity.id : null}
                          readyThresholdPct={manualSnapshot?.readyToDispatchPct ?? 90}
                          autoUnderfillAssign={manualSnapshot?.autoUnderfillAssign ?? false}
                          bulkProposals={bulkProposals}
                          onSelectRack={(item) => {
                            setFillCheck(null);
                            setSuggestion(null);
                            setLastSelectedRackId(item.id);
                            setSelectedEntity({ kind: 'rack', id: item.id });
                            setFocusTarget((prev) => ({ x: item.x, y: item.y, seq: (prev?.seq ?? 0) + 1 }));
                            simWorkerRef.current?.postMessage({ type: 'SET_HIGHLIGHTED_RACK', payload: { rackId: item.id } });
                          }}
                          onPreviewBulk={(rackIds) =>
                            simWorkerRef.current?.postMessage({ type: 'PREVIEW_BULK_TASKS', payload: { rackIds } })
                          }
                          onConfirmBulk={(proposals) => {
                            simWorkerRef.current?.postMessage({ type: 'EXECUTE_BULK_TASKS', payload: { proposals } });
                            setBulkProposals(null);
                          }}
                          onClearBulk={() => setBulkProposals(null)}
                          onSetAutoUnderfill={(enabled) =>
                            simWorkerRef.current?.postMessage({ type: 'SET_AUTO_UNDERFILL', payload: { enabled } })
                          }
                          onRefresh={() => simWorkerRef.current?.postMessage({ type: 'REQUEST_RACK_FINDER' })}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="min-h-[380px] min-w-0 flex-1">
                <FloorCanvas
                  mapMeta={mapMeta}
                  snapshotRef={snapshotRef}
                  layers={layers}
                  selectedEntity={selectedEntity}
                  onSelectEntity={(sel) => {
                    if (sel?.kind !== 'rack') {
                      setFillCheck(null);
                      setSuggestion(null);
                    }
                    if (sel?.kind === 'station' && mapMeta) {
                      const st = mapMeta.stations.find((s) => s.id === sel.id);
                      if (st) {
                        setFocusTarget((prev) => ({ x: st.x, y: st.y, seq: (prev?.seq ?? 0) + 1 }));
                      }
                    }
                    setSelectedEntity(sel);
                  }}
                  onFpsSample={setFps}
                  focusTarget={focusTarget}
                  pickStopMode={pickStopMode}
                  onPickStop={(stop) => {
                    setRouteStops((prev) => [...prev, stop]);
                    showToast(`Added route stop: ${stop.label}`);
                  }}
                />
              </div>

              <div className="h-[340px] w-full shrink-0 lg:h-full lg:w-[316px]">
                <InspectorPanel
                  inspected={inspected}
                  fillCheck={fillCheck}
                  suggestion={suggestion}
                  onClose={() => setSelectedEntity(null)}
                  onInspectRack={(rid) => {
                    setFillCheck(null);
                    setSuggestion(null);
                    setSelectedEntity({ kind: 'rack', id: rid });
                    const found = rackFinderItems.find((i) => i.id === rid);
                    if (found) {
                      setFocusTarget((prev) => ({ x: found.x, y: found.y, seq: (prev?.seq ?? 0) + 1 }));
                    }
                  }}
                  onInspectRobot={(robotId) => setSelectedEntity({ kind: 'robot', id: robotId })}
                  onCheckFill={(rackId) =>
                    simWorkerRef.current?.postMessage({ type: 'CHECK_FILL', payload: { rackId } })
                  }
                  onSuggestTask={(rackId) =>
                    simWorkerRef.current?.postMessage({ type: 'SUGGEST_TASK', payload: { rackId } })
                  }
                  onAssignTask={(opts) =>
                    simWorkerRef.current?.postMessage({ type: 'ASSIGN_MANUAL_TASK', payload: opts })
                  }
                  onCancelTask={(taskId) =>
                    simWorkerRef.current?.postMessage({ type: 'CANCEL_TASK', payload: { taskId } })
                  }
                  onSetRackHold={(rackId, hold) =>
                    simWorkerRef.current?.postMessage({ type: 'SET_RACK_HOLD', payload: { rackId, hold } })
                  }
                  onSetRackOverride={(rackId, override) =>
                    simWorkerRef.current?.postMessage({ type: 'SET_RACK_OVERRIDE', payload: { rackId, override } })
                  }
                  onSendRackStorage={(rackId) =>
                    simWorkerRef.current?.postMessage({ type: 'SEND_RACK_STORAGE', payload: { rackId } })
                  }
                  onMoveSectionItem={(rackId, fromIdx, toIdx, qty) =>
                    simWorkerRef.current?.postMessage({ type: 'MOVE_SECTION_ITEM', payload: { rackId, fromIdx, toIdx, qty } })
                  }
                  onSetRobotOverride={(robotId, override) =>
                    simWorkerRef.current?.postMessage({ type: 'SET_ROBOT_OVERRIDE', payload: { robotId, override } })
                  }
                  onPauseRobot={(robotId, paused) =>
                    simWorkerRef.current?.postMessage({ type: 'PAUSE_ROBOT', payload: { robotId, paused } })
                  }
                  onEstopRobot={(robotId) =>
                    simWorkerRef.current?.postMessage({ type: 'ESTOP_ROBOT', payload: { robotId } })
                  }
                  onResumeEstopRobot={(robotId) =>
                    simWorkerRef.current?.postMessage({ type: 'RESUME_ESTOP_ROBOT', payload: { robotId } })
                  }
                  onSendToCharger={(robotId) =>
                    simWorkerRef.current?.postMessage({ type: 'SEND_TO_CHARGER', payload: { robotId } })
                  }
                  lastSelectedRackId={lastSelectedRackId}
                  onOpenStation={(stationId) =>
                    simWorkerRef.current?.postMessage({ type: 'STATION_OPEN', payload: { stationId } })
                  }
                  onPauseStation={(stationId, paused) =>
                    simWorkerRef.current?.postMessage({ type: 'STATION_PAUSE', payload: { stationId, paused } })
                  }
                  onCloseStation={(stationId) =>
                    simWorkerRef.current?.postMessage({ type: 'STATION_CLOSE', payload: { stationId } })
                  }
                  onSetStationPriority={(stationId, priority) =>
                    simWorkerRef.current?.postMessage({ type: 'STATION_SET_PRIORITY', payload: { stationId, priority } })
                  }
                  onSendRackToStation={(rackId, stationId) =>
                    simWorkerRef.current?.postMessage({ type: 'SEND_RACK_TO_STATION', payload: { rackId, stationId } })
                  }
                />
              </div>
            </div>

            {/* Docked Manual Control, Route Builder, Task Queue & Audit Log */}
            <ManualControlPanel
              open={manualOpen}
              onToggleOpen={() => setManualOpen((v) => !v)}
              snapshot={manualSnapshot}
              selectedRobotId={selectedEntity?.kind === 'robot' ? selectedEntity.id : null}
              selectedRackId={selectedEntity?.kind === 'rack' ? selectedEntity.id : null}
              stations={mapMeta?.stations ?? []}
              routeStops={routeStops}
              pickStopMode={pickStopMode}
              routePreviewMeta={routePreviewMeta}
              onSetMode={(mode: ControlMode) =>
                simWorkerRef.current?.postMessage({ type: 'SET_CONTROL_MODE', payload: { mode } })
              }
              onSetReadyThreshold={(pct) =>
                simWorkerRef.current?.postMessage({ type: 'SET_READY_THRESHOLD', payload: { pct } })
              }
              onSetEstopAll={(stopped) =>
                simWorkerRef.current?.postMessage({ type: 'ESTOP_ALL', payload: { stopped } })
              }
              onDriveStep={(robotId, dx, dy) =>
                simWorkerRef.current?.postMessage({ type: 'DRIVE_ROBOT_STEP', payload: { robotId, dx, dy } })
              }
              onLiftRack={(robotId) =>
                simWorkerRef.current?.postMessage({ type: 'LIFT_RACK', payload: { robotId } })
              }
              onSetDownRack={(robotId) =>
                simWorkerRef.current?.postMessage({ type: 'SET_DOWN_RACK', payload: { robotId } })
              }
              onPauseRobot={(robotId, paused) =>
                simWorkerRef.current?.postMessage({ type: 'PAUSE_ROBOT', payload: { robotId, paused } })
              }
              onEstopRobot={(robotId) =>
                simWorkerRef.current?.postMessage({ type: 'ESTOP_ROBOT', payload: { robotId } })
              }
              onResumeEstopRobot={(robotId) =>
                simWorkerRef.current?.postMessage({ type: 'RESUME_ESTOP_ROBOT', payload: { robotId } })
              }
              onSendToCharger={(robotId) =>
                simWorkerRef.current?.postMessage({ type: 'SEND_TO_CHARGER', payload: { robotId } })
              }
              onSendRackStorage={(rackId) =>
                simWorkerRef.current?.postMessage({ type: 'SEND_RACK_STORAGE', payload: { rackId } })
              }
              onAssignTask={(payload: {
                rackId: string;
                taskType: ManualTaskType;
                robotId: string | null;
                inboundStationId: string | null;
                pickStationId: string | null;
                outboundStationId: string | null;
                priority: PriorityLevel;
                stops?: RouteStop[];
              }) => simWorkerRef.current?.postMessage({ type: 'ASSIGN_MANUAL_TASK', payload })}
              onTogglePickStopMode={() => setPickStopMode((v) => !v)}
              onAddRouteStop={(stop) => setRouteStops((prev) => [...prev, stop])}
              onMoveRouteStop={(idx, dir) => {
                setRouteStops((prev) => {
                  const next = prev.slice();
                  const swap = dir === 'up' ? idx - 1 : idx + 1;
                  if (swap < 0 || swap >= next.length) return prev;
                  [next[idx], next[swap]] = [next[swap], next[idx]];
                  return next;
                });
              }}
              onRemoveRouteStop={(idx) => setRouteStops((prev) => prev.filter((_, i) => i !== idx))}
              onClearRouteStops={() => {
                setRouteStops([]);
                setRoutePreviewMeta(null);
                setPickStopMode(false);
                simWorkerRef.current?.postMessage({ type: 'CLEAR_PREVIEW_ROUTE' });
              }}
              onPreviewRoute={(robotId, stops) =>
                simWorkerRef.current?.postMessage({ type: 'PREVIEW_MULTI_STOP', payload: { robotId, stops } })
              }
              onRerouteRobot={(robotId, gx, gy) =>
                simWorkerRef.current?.postMessage({ type: 'REROUTE_ROBOT', payload: { robotId, gx, gy } })
              }
              onCancelTask={(taskId) =>
                simWorkerRef.current?.postMessage({ type: 'CANCEL_TASK', payload: { taskId } })
              }
              onUndoTask={(taskId) =>
                simWorkerRef.current?.postMessage({ type: 'UNDO_TASK', payload: { taskId } })
              }
              onRetryTask={(taskId) =>
                simWorkerRef.current?.postMessage({ type: 'RETRY_TASK', payload: { taskId } })
              }
              onReorderTask={(taskId, direction) =>
                simWorkerRef.current?.postMessage({ type: 'REORDER_TASK', payload: { taskId, direction } })
              }
            />

            {/* Robot state + Station type & health legend */}
            <div className="space-y-1.5 rounded-md border border-[#223047] bg-[#101928] px-4 py-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Robots</span>
                {ROBOT_STATES.map((st) => {
                  const m = ROBOT_STATE_META[st];
                  return (
                    <div key={st} className="flex items-center gap-1.5">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: m.color }}
                      />
                      <span className="text-slate-300">{m.label}:</span>
                      <span className="font-mono tabular-nums text-slate-100">
                        {summary?.robotStateCounts[st] ?? 0}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#1d2b40] pt-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Stations</span>
                {(['inbound', 'pick', 'outbound'] as StationKind[]).map((k) => {
                  const tm = STATION_TYPE_META[k];
                  return (
                    <div key={k} className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${tm.bgClass} ${tm.textClass} ${tm.borderClass}`}>
                      <StationTypeIcon kind={k} className="h-2.5 w-2.5" />
                      <span>{tm.label} ({tm.short})</span>
                    </div>
                  );
                })}
                <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Health</span>
                {(['running', 'busy', 'problem', 'idle'] as StationHealthState[]).map((hk) => {
                  const hm = STATION_HEALTH_META[hk];
                  const cnt = stationRows.filter((s) => s.health === hk).length;
                  return (
                    <div key={hk} className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${hm.bgClass} ${hm.textClass} ${hm.borderClass}`}>
                      <StationHealthIcon health={hk} className="h-2.5 w-2.5" />
                      <span>{hm.label}</span>
                      <span className="font-mono tabular-nums">{cnt}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'inventory' && (
          <InventoryView
            summary={summary}
            rows={skuRows}
            onRefresh={() =>
              simWorkerRef.current?.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'inventory' } })
            }
          />
        )}

        {tab === 'orders' && (
          <OrdersView
            summary={summary}
            orders={orders}
            onRefresh={() =>
              simWorkerRef.current?.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'orders' } })
            }
          />
        )}

        {tab === 'rack_loading' && (
          <RackLoadingView
            dockItems={dockQueue}
            activeRack={rackLoadingTarget}
            activeStowRule={config.stowRule}
            lastFeedback={manualPlaceFeedback}
            onSelectRackId={(rackId) => {
              setManualPlaceFeedback(null);
              simWorkerRef.current?.postMessage({ type: 'INSPECT', payload: { kind: 'rack', id: rackId } });
            }}
            onManualPlace={(skuId, qty, rackId, sectionIdx) => {
              simWorkerRef.current?.postMessage({
                type: 'MANUAL_PLACE',
                payload: { skuId, qty, rackId, sectionIdx },
              });
            }}
            onSetStowRule={(rule: StowRuleId) => {
              setConfig((prev) => ({ ...prev, stowRule: rule }));
              simWorkerRef.current?.postMessage({ type: 'SET_STOW_RULE', payload: { rule } });
              showToast(`Auto stow rule set to "${rule}".`);
            }}
            onAutoLoadBatch={(rule, count) => {
              simWorkerRef.current?.postMessage({
                type: 'AUTO_LOAD_BATCH',
                payload: { rule, count },
              });
            }}
            onRefresh={() => {
              simWorkerRef.current?.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'dock_queue' } });
            }}
          />
        )}

        {tab === 'strategy' && (
          <StrategyLabView
            activeStrategy={activeStrategy}
            savedBundles={savedBundles}
            comparisonResults={comparisonResults}
            comparisonRunning={comparisonRunning}
            comparisonProgressText={comparisonProgressText}
            onApplyStrategy={(bundle) => {
              setActiveStrategy(bundle);
              simWorkerRef.current?.postMessage({ type: 'UPDATE_STRATEGY', payload: { strategy: bundle } });
            }}
            onSaveBundle={handleSaveBundle}
            onRunComparison={handleRunComparison}
            onRecordFallback={() => {
              simWorkerRef.current?.postMessage({ type: 'RECORD_FALLBACK' });
            }}
            experimentReport={experimentReport}
            experimentRunning={experimentRunning}
            experimentDone={experimentDone}
            experimentTotal={experimentTotal}
            experimentProgressText={experimentProgressText}
            onRunExperiment10={handleRunExperiment10}
            onCancelExperiment10={handleCancelExperiment10}
          />
        )}

        {tab === 'delay' && (
          <DelayAnalyzerView
            analysis={delayAnalysis}
            onRefresh={() => simWorkerRef.current?.postMessage({ type: 'REQUEST_DELAY_ANALYSIS' })}
            onInspectEntity={(kind, id) => {
              setTab('floor');
              setSelectedEntity({ kind, id });
            }}
          />
        )}

        {tab === 'safety' && (
          <SafetyPanel
            safety={safetyState}
            stations={stationRows}
            onRefresh={() => {
              simWorkerRef.current?.postMessage({ type: 'REQUEST_SAFETY_STATE' });
              simWorkerRef.current?.postMessage({ type: 'REQUEST_STATION_MONITOR' });
            }}
            onAddZone={(name, x1, y1, x2, y2, reason) =>
              simWorkerRef.current?.postMessage({
                type: 'ADD_RESTRICTED_ZONE',
                payload: { name, x1, y1, x2, y2, reason },
              })
            }
            onRemoveZone={(zoneId, confirmed) =>
              simWorkerRef.current?.postMessage({
                type: 'REMOVE_RESTRICTED_ZONE',
                payload: { zoneId, confirmed },
              })
            }
            onLockStation={(stationId, reason) =>
              simWorkerRef.current?.postMessage({
                type: 'LOCKOUT_STATION',
                payload: { stationId, reason },
              })
            }
            onUnlockStation={(stationId, confirmed) =>
              simWorkerRef.current?.postMessage({
                type: 'UNLOCK_STATION',
                payload: { stationId, confirmed },
              })
            }
            onStopRobot={(robotId, reason) =>
              simWorkerRef.current?.postMessage({
                type: 'STOP_FAULTY_ROBOT',
                payload: { robotId, reason },
              })
            }
            onRestartRobot={(robotId, confirmed) =>
              simWorkerRef.current?.postMessage({
                type: 'RESTART_ROBOT',
                payload: { robotId, confirmed },
              })
            }
            onEmergencyStopAll={(stopped) =>
              simWorkerRef.current?.postMessage({ type: 'ESTOP_ALL', payload: { stopped } })
            }
          />
        )}

        {tab === 'export' && (
          <DataExportView
            bundle={exportBundle}
            onRefresh={() => simWorkerRef.current?.postMessage({ type: 'REQUEST_EXPORT_BUNDLE' })}
          />
        )}

        {tab === 'case_study' && (
          <CaseStudyPage
            experimentReport={experimentReport}
            onOpenExperiment={() => setTab('strategy')}
            onStartDemo={startGuidedDemo}
            onOpenSimulator={() => setTab('floor')}
          />
        )}

        {tab === 'how_to' && (
          <HowToPage
            onOpenTab={(target) => setTab(target)}
            onStartDemo={startGuidedDemo}
          />
        )}

        {tab === 'analytics' && (
          <AnalyticsView
            summary={summary}
            rackRows={rackRows}
            events={events}
            report={report}
            onRefresh={() => {
              simWorkerRef.current?.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'racks' } });
              simWorkerRef.current?.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'events' } });
            }}
            onGenerateReport={() => {
              simWorkerRef.current?.postMessage({ type: 'REQUEST_DATA', payload: { kind: 'report' } });
            }}
          />
        )}

        {tab === 'diagnostics' && (
          <DiagnosticsView
            health={health}
            fps={fps}
            summary={summary}
            testResults={testResults}
            testsRunning={testsRunning}
            errorLog={errorLog}
            onRunQuickTests={() => runTests(false)}
            onRunFullTests={() => runTests(true)}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            config={config}
            onApplyConfig={(next) => handleReset(next)}
            onInject={(action) => {
              simWorkerRef.current?.postMessage({ type: 'INJECT', payload: { action } });
              showToast(`Injected event: ${action.replace('_', ' ')}`);
            }}
          />
        )}
      </main>

      {/* Guided Demo Overlay */}
      {demoActive && (
        <GuidedDemoOverlay
          step={demoStep}
          busy={demoBusy}
          fifoMetrics={demoFifoMetrics}
          cutoffMetrics={demoCutoffMetrics}
          onBack={() => runDemoStep(Math.max(0, demoStep - 1))}
          onNext={() => runDemoStep(Math.min(4, demoStep + 1))}
          onSkip={() => runDemoStep(4)}
          onExit={exitGuidedDemo}
        />
      )}

      {/* Toast notification */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-40 rounded-md border border-[#2d405d] bg-[#132033] px-4 py-2.5 text-xs text-slate-100 shadow-lg">
          {toast}
        </div>
      )}

      <GuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onOpenFullGuide={() => setTab('how_to')}
      />
    </div>
  );
}
