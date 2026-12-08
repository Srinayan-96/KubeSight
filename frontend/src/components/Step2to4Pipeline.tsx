/**
 * Step2to4Pipeline — YAML input → Validate → Deploy Sandbox → Run Resilience Tests.
 *
 * Steps 2, 3, and 4 share state (the deployed sandbox namespace, test results) so
 * they live in one component driven by an internal substep (2 | 3 | 4).
 * When Step 4 test results are available the parent receives them via onTestComplete.
 *
 * All data shown comes from real backend calls — no fake values.
 */
import React, { useState, useEffect, useCallback } from 'react';
import {
  FileCode, CheckCircle2, AlertOctagon, Play, Trash2, Box,
  ShieldCheck, Zap, Upload, AlertTriangle, ChevronRight,
  Loader2, Settings, RefreshCw, Layers, Gauge, Info
} from 'lucide-react';
import { apiClient } from '../services/apiClient';

// ─── Types ──────────────────────────────────────────────────────────────────

interface ValidationError {
  line: number;
  rule: string;
  message: string;
}

interface ValidationResult {
  valid: boolean;
  error_count: number;
  errors: (string | ValidationError)[];
  warnings: string[];
  resources_detected: string[];
}

interface PodRecord {
  name: string;
  namespace: string;
  phase: string;
  ready: boolean;
  restarts: number;
  terminated_reason?: string | null;
  exit_code?: number | null;
  ip: string;
  node: string;
}

export interface TestMetrics {
  requests_per_sec: number;
  p95_latency_ms: number;
  error_rate_pct: number;
  total_requests: number;
  error_requests: number;
  status_codes: Record<string, number>;
  cpu_millicores: number;
  memory_mib: number;
  recovery_seconds?: number | null;
  time_to_ready_sec?: number | null;
  time_to_serving_sec?: number | null;
  downtime_ms?: number;
  failed_probes?: number;
  total_probes?: number;
  sampling_method?: string;
  cpu_throttling_pct?: number;
  baseline_concurrency?: number | null;
  final_concurrency?: number | null;
  duration_seconds?: number | null;
  target_qps?: number | null;
  initial_replicas?: number;
  scaled_to_replicas?: number;
}

export interface TestResult {
  experiment_id: string;
  namespace: string;
  scenario_type: 'traffic' | 'pod_failure';
  traffic_multiplier: number;
  verdict: 'PASSED' | 'FAILED';
  verdict_explanation: string;
  metrics: TestMetrics;
  pods: PodRecord[];
  hpa?: {
    min_replicas?: number;
    max_replicas?: number;
    current_replicas?: number;
    desired_replicas?: number;
  } | null;
}

/** Measurements emitted to parent so Steps 5 & 6 can consume them. */
export interface SandboxMeasurements {
  namespace: string;
  trafficResult: TestResult | null;    // 3× traffic test result
  podFailureResult: TestResult | null; // pod-kill test result
  replicaCount: number;                // from pods at sandbox creation
  memoryMib: number;                   // measured memory during traffic test
  cpuMillicores: number;               // measured cpu during traffic test
  yamlContent: string;                 // original YAML for reference
}

interface Props {
  currentSubstep: 2 | 3 | 4;
  onSubstepChange: (s: 2 | 3 | 4) => void;
  onTestComplete: (m: SandboxMeasurements) => void;
  /** Called when sandbox is torn down so parent can reset downstream steps */
  onSandboxDestroyed: () => void;
  /** Injected by parent so the right panel can track the sandbox */
  onSandboxCreated: (namespace: string) => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

export const Step2to4Pipeline: React.FC<Props> = ({
  currentSubstep,
  onSubstepChange,
  onTestComplete,
  onSandboxDestroyed,
  onSandboxCreated,
}) => {
  // ── Step 2 state
  const [yamlContent, setYamlContent] = useState<string>('');
  const [samples, setSamples] = useState<Record<string, any>>({});
  const [selectedSample, setSelectedSample] = useState<string>('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // ── Step 3 state
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [deployedNamespace, setDeployedNamespace] = useState<string | null>(null);
  const [sandboxPods, setSandboxPods] = useState<PodRecord[]>([]);

  // ── "My Sandboxes" list & lifecycle state
  const [activeSandboxes, setActiveSandboxes] = useState<any[]>([]);
  const [isLoadingSandboxes, setIsLoadingSandboxes] = useState(false);
  const [showSandboxList, setShowSandboxList] = useState(false);

  // ── Step 4 state & configurable thresholds
  const [runningTest, setRunningTest] = useState<'traffic' | 'pod_failure' | null>(null);
  const [trafficTestMultiplier, setTrafficTestMultiplier] = useState<number>(3.0);
  const [trafficDuration, setTrafficDuration] = useState<number>(30);
  const [trafficResult, setTrafficResult] = useState<TestResult | null>(null);
  const [podFailureResult, setPodFailureResult] = useState<TestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // ── Step 3: pod quota
  const [maxPods, setMaxPods] = useState<number>(10);
  // Track original deployed YAML so we can detect edits
  const [deployedYaml, setDeployedYaml] = useState<string | null>(null);
  const yamlChangedAfterDeploy = deployedNamespace !== null &&
    deployedYaml !== null &&
    yamlContent.trim() !== deployedYaml.trim();

  const [thresholds, setThresholds] = useState({
    max_p95_latency_ms: 200,
    max_error_rate_pct: 5.0,
    max_cpu_throttling_pct: 20.0,
  });
  const [showThresholdConfig, setShowThresholdConfig] = useState(false);

  // ── Load sample manifests on mount
  useEffect(() => {
    (async () => {
      try {
        const data = await apiClient.getSamples();
        setSamples(data);
      } catch (err: any) {
        console.warn('Failed to load sample manifests:', err.message);
      }
    })();
    refreshSandboxes();
  }, []);

  const refreshSandboxes = async () => {
    setIsLoadingSandboxes(true);
    try {
      const list = await apiClient.listSandboxes();
      setActiveSandboxes(list);
    } catch {
      /* ignore */
    } finally {
      setIsLoadingSandboxes(false);
    }
  };

  const handleDeleteSandbox = async (ns: string) => {
    try {
      await apiClient.deleteSandbox(ns);
      if (ns === deployedNamespace) {
        handleTeardownLocal();
      }
      refreshSandboxes();
    } catch (err: any) {
      alert(`Failed to delete sandbox: ${err.message}`);
    }
  };

  const handleSelectSample = (key: string) => {
    setSelectedSample(key);
    if (samples[key]) {
      setYamlContent(samples[key].yaml);
      setValidationResult(null);
      setValidationError(null);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setYamlContent(content);
      setSelectedSample('custom-upload');
      setValidationResult(null);
      setValidationError(null);
    };
    reader.readAsText(file);
  };

  // ── Step 2: Validate YAML
  const handleValidate = async () => {
    if (!yamlContent.trim()) {
      setValidationError('Please paste or upload a YAML manifest first.');
      return;
    }
    setIsValidating(true);
    setValidationError(null);
    try {
      const result: ValidationResult = await apiClient.validateManifest(yamlContent);
      setValidationResult(result);
      if (result.valid) {
        onSubstepChange(3);
      }
    } catch (err: any) {
      setValidationError(err.message ?? 'Manifest validation request failed');
      setValidationResult(null);
    } finally {
      setIsValidating(false);
    }
  };

  // ── Step 3: Deploy to sandbox
  const handleDeploy = async () => {
    if (!validationResult?.valid) return;
    setIsDeploying(true);
    setDeployError(null);
    try {
      const data = await apiClient.deploySandbox(yamlContent, 'sandbox', maxPods);
      setDeployedNamespace(data.namespace);
      setDeployedYaml(yamlContent);  // remember what was deployed
      setSandboxPods(data.pods ?? []);
      onSandboxCreated(data.namespace);
      onSubstepChange(4);
      refreshSandboxes();
    } catch (err: any) {
      setDeployError(err.message ?? 'Sandbox deployment failed');
    } finally {
      setIsDeploying(false);
    }
  };

  // ── Step 4: Run a test scenario
  const handleRunTest = async (scenarioType: 'traffic' | 'pod_failure', multiplier = 3.0) => {
    if (!deployedNamespace) return;
    setRunningTest(scenarioType);
    setTestError(null);
    try {
      const data = await apiClient.testSandbox(deployedNamespace, scenarioType, multiplier, trafficDuration, thresholds);
      // Handle non-HTTP workload gracefully
      if (data.workload_type === 'non-http') {
        setTestError(`${data.error} ${data.hint || ''}`);
        setRunningTest(null);
        return;
      }
      const result: TestResult = {
        experiment_id: data.experiment_id,
        namespace: data.namespace,
        scenario_type: scenarioType,
        traffic_multiplier: multiplier,
        verdict: data.verdict,
        verdict_explanation: data.verdict_explanation,
        metrics: data.metrics,
        pods: data.pods ?? [],
        hpa: data.hpa ?? null,
      };
      if (scenarioType === 'traffic') {
        setTrafficResult(result);
      } else {
        setPodFailureResult(result);
      }
      setSandboxPods(data.pods ?? sandboxPods);
      refreshSandboxes();
    } catch (err: any) {
      setTestError(err.message ?? 'Test execution failed');
    } finally {
      setRunningTest(null);
    }
  };

  // ── Emit measurements upward when both tests have results
  const handleProceedToSimulator = useCallback(() => {
    if (!deployedNamespace) return;
    const m: SandboxMeasurements = {
      namespace: deployedNamespace,
      trafficResult,
      podFailureResult,
      replicaCount: sandboxPods.filter((p) => p.ready).length || sandboxPods.length || 2,
      memoryMib: trafficResult?.metrics.memory_mib ?? 0,
      cpuMillicores: trafficResult?.metrics.cpu_millicores ?? 0,
      yamlContent,
    };
    onTestComplete(m);
  }, [deployedNamespace, trafficResult, podFailureResult, sandboxPods, yamlContent, onTestComplete]);

  // ── Teardown sandbox
  const handleTeardownLocal = () => {
    setDeployedNamespace(null);
    setDeployedYaml(null);
    setSandboxPods([]);
    setTrafficResult(null);
    setPodFailureResult(null);
    setValidationResult(null);
    setTestError(null);
    onSubstepChange(2);
    onSandboxDestroyed();
  };

  const handleTeardown = async () => {
    if (!deployedNamespace) return;
    try {
      await apiClient.teardownSandbox(deployedNamespace);
    } catch { /* best effort */ }
    handleTeardownLocal();
    refreshSandboxes();
  };

  const bothTestsDone = trafficResult !== null && podFailureResult !== null;

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">

      {/* ════════════════ STEP 2 — ADD YAML ════════════════ */}
      <div className="console-card p-5 space-y-4">
        <SectionHeader
          icon={<FileCode className="w-4 h-4 text-blue-400" />}
          title="Step 2 — Add Your Kubernetes YAML"
          subtitle="Paste or upload any manifest (Deployment, Service, HPA). We validate it before touching any cluster."
          badge={validationResult?.valid ? 'Valid ✓' : validationResult ? `${validationResult.error_count} errors` : 'Not validated'}
          badgeColor={validationResult?.valid ? 'emerald' : validationResult ? 'rose' : 'slate'}
        />

        {/* Sample picker + File upload */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-medium">Or pick a sample:</span>
            <select
              value={selectedSample}
              onChange={(e) => handleSelectSample(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#0e1118] border border-[#1e2433] text-xs text-slate-200 focus:outline-none focus:border-blue-500 font-mono"
            >
              <option value="">-- Choose a sample --</option>
              {Object.entries(samples).map(([k, s]) => (
                <option key={k} value={k}>{s.title}</option>
              ))}
            </select>
          </div>

          <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 flex items-center gap-1.5 cursor-pointer border border-slate-700">
            <Upload className="w-3.5 h-3.5" />
            Upload .yaml file
            <input type="file" accept=".yaml,.yml" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        {/* YAML editor textarea */}
        <div className="relative">
          <textarea
            value={yamlContent}
            onChange={(e) => {
              setYamlContent(e.target.value);
              setValidationResult(null);
              setValidationError(null);
            }}
            placeholder="# Paste your Deployment, Service, and HPA YAML here..."
            rows={14}
            className="w-full p-3.5 rounded-lg bg-[#0a0d14] border border-[#1e2433] text-xs text-slate-200 font-mono focus:outline-none focus:border-blue-500 leading-relaxed resize-y"
            spellCheck={false}
          />
        </div>

        {/* Action row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            onClick={handleValidate}
            disabled={isValidating || !yamlContent.trim()}
            className="btn-console-primary text-xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isValidating
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Validating…</>
              : <><CheckCircle2 className="w-3.5 h-3.5" /> Validate Manifest</>}
          </button>
          <span className="text-[11px] text-slate-500">
            Runs real <code className="text-slate-400 font-mono">kubectl apply --dry-run=server</code> + 8 production rule checks
          </span>
        </div>

        {/* Validation errors / warnings banner */}
        {validationError && <ErrorBanner message={validationError} />}

        {validationResult && (
          <div className={`p-4 rounded-lg border text-xs space-y-2 font-mono ${
            validationResult.valid
              ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-950/20 border-rose-500/30 text-rose-300'
          }`}>
            <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider">
              {validationResult.valid
                ? <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                : <AlertOctagon className="w-4 h-4 text-rose-400" />}
              {validationResult.valid
                ? 'Manifest Verified — Passed dry-run and lint checks'
                : `Validation Failed — ${validationResult.error_count} error${validationResult.error_count !== 1 ? 's' : ''} detected`}
            </div>

            {!validationResult.valid && (
              <ul className="space-y-1.5 pt-2 text-[11px] list-disc list-inside">
                {validationResult.errors.map((err, i) => (
                  <li key={i} className="text-rose-200">
                    {typeof err === 'string'
                      ? err
                      : `[Line ${err.line ?? '?'}] ${err.rule}: ${err.message}`}
                  </li>
                ))}
              </ul>
            )}
            {validationResult.warnings.length > 0 && (
              <div className="space-y-1 text-[11px] text-amber-300">
                {validationResult.warnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3 h-3 text-amber-400 flex-shrink-0" />
                    {w}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Parsed resource summary */}
        {validationResult?.valid && validationResult.resources_detected.length > 0 && (
          <div className="p-3 rounded-lg bg-[#0e1118] border border-[#1e2433] text-xs space-y-2">
            <span className="text-slate-400 font-medium block">Resources in this manifest:</span>
            <div className="flex flex-wrap gap-2">
              {validationResult.resources_detected.map((r) => (
                <span key={r} className="px-2.5 py-1 rounded bg-blue-600/10 border border-blue-500/20 text-blue-300 font-mono text-[11px]">
                  {r}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* ── Re-deploy banner: shown when YAML changed while a sandbox is live ── */}
        {yamlChangedAfterDeploy && validationResult?.valid && (
          <div className="p-3.5 rounded-lg border border-amber-500/40 bg-amber-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2 text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">YAML changed since last deploy</div>
                <p className="text-amber-300/70 mt-0.5">
                  Your active sandbox <code className="font-mono text-amber-300">{deployedNamespace}</code> is
                  running the old manifest. Re-deploy to test your changes in a fresh sandbox.
                  The old sandbox will be torn down automatically.
                </p>
              </div>
            </div>
            <button
              onClick={async () => {
                // Tear down old sandbox then deploy new YAML
                if (deployedNamespace) {
                  try { await apiClient.teardownSandbox(deployedNamespace); } catch { /* best effort */ }
                }
                handleTeardownLocal();
                // Trigger deploy immediately
                setIsDeploying(true);
                setDeployError(null);
                try {
                  const data = await apiClient.deploySandbox(yamlContent, 'sandbox', maxPods);
                  setDeployedNamespace(data.namespace);
                  setDeployedYaml(yamlContent);
                  setSandboxPods(data.pods ?? []);
                  onSandboxCreated(data.namespace);
                  onSubstepChange(4);
                  refreshSandboxes();
                } catch (err: any) {
                  setDeployError(err.message ?? 'Re-deploy failed');
                } finally {
                  setIsDeploying(false);
                }
              }}
              disabled={isDeploying}
              className="flex-shrink-0 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1.5 disabled:opacity-50"
            >
              {isDeploying
                ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Re-deploying…</>
                : <><Play className="w-3.5 h-3.5" /> Re-deploy Updated YAML</>}
            </button>
          </div>
        )}
      </div>

      {/* ════════════════ STEP 3 — CREATE SANDBOX ════════════════ */}
      <div className={`console-card p-5 space-y-4 transition-opacity ${currentSubstep >= 3 || validationResult?.valid ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
        <SectionHeader
          icon={<Box className="w-4 h-4 text-teal-400" />}
          title="Step 3 — Create Sandbox & Deploy"
          subtitle="Creates an isolated Minikube namespace (sandbox-xxxxxx) with ResourceQuota (4 CPU, 4Gi Mem) and auto-expiry TTL (2h)."
          badge={deployedNamespace ? `sandbox: ${deployedNamespace}` : 'Not deployed'}
          badgeColor={deployedNamespace ? 'teal' : 'slate'}
        />

        {!deployedNamespace ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-400 leading-relaxed">
              A fresh Kubernetes namespace will be created exclusively for your workload with automated resource boundaries
              and auto-deletion reaper.
            </p>

            {/* Pod quota control */}
            <div className="p-3 rounded-lg bg-[#0e1118] border border-[#1e2433] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="text-slate-300 font-medium">Pod quota for this sandbox</label>
                <span className="font-mono text-teal-300 font-semibold">{maxPods} pods max</span>
              </div>
              <input
                type="range" min={3} max={25} step={1}
                value={maxPods}
                onChange={(e) => setMaxPods(parseInt(e.target.value))}
                className="w-full"
              />
              <div className="flex gap-1.5">
                {[3, 5, 10, 15, 25].map((v) => (
                  <button key={v} onClick={() => setMaxPods(v)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                      maxPods === v ? 'bg-teal-600 text-white border-teal-500' : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                    }`}>{v}</button>
                ))}
              </div>
              <p className="text-[10px] text-slate-500">
                If your YAML has an HPA with maxReplicas up to {maxPods}, Kubernetes can scale up to that many pods.
                Default 10 is enough for most tests. Set higher if testing aggressive autoscaling.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleDeploy}
                disabled={isDeploying || !validationResult?.valid}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isDeploying
                  ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Creating sandbox…</>
                  : <><Play className="w-3.5 h-3.5" /> Create Sandbox & Deploy</>}
              </button>
              <button
                onClick={() => { setShowSandboxList(!showSandboxList); refreshSandboxes(); }}
                className="px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center gap-1.5 border border-slate-700"
              >
                <Layers className="w-3.5 h-3.5 text-teal-400" />
                My Sandboxes ({activeSandboxes.length})
              </button>
              {!validationResult?.valid && (
                <span className="text-xs text-slate-500">Validate the YAML first to unlock this step.</span>
              )}
            </div>
            {deployError && <ErrorBanner message={deployError} />}
          </div>
        ) : (
          <div className="space-y-3">
            {/* Live pod cards */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">
                Pods in <code className="text-blue-400 font-mono">{deployedNamespace}</code>
              </span>
              <div className="flex items-center gap-3">
                <span className="text-slate-500 font-mono text-[11px]">
                  {sandboxPods.filter((p) => p.ready).length}/{sandboxPods.length} ready
                </span>
                <button
                  onClick={() => { setShowSandboxList(!showSandboxList); refreshSandboxes(); }}
                  className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
                >
                  <Layers className="w-3 h-3 text-teal-400" />
                  My Sandboxes ({activeSandboxes.length})
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {sandboxPods.map((pod) => <PodCard key={pod.name} pod={pod} />)}
              {sandboxPods.length === 0 && (
                <p className="text-xs text-slate-500 col-span-3">
                  No pods found yet — they may still be scheduling.
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={handleTeardown}
                className="px-2.5 py-1 rounded text-xs font-medium bg-rose-900/30 hover:bg-rose-800/40 text-rose-300 border border-rose-500/30 flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Tear Down Sandbox
              </button>
            </div>
          </div>
        )}

        {/* "My Sandboxes" Active List Panel */}
        {showSandboxList && (
          <div className="mt-3 p-3 rounded-lg bg-[#0e1118] border border-[#1e2433] space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-teal-400" />
                Active Ephemeral Sandboxes (Limit: 5 max, 2h TTL auto-reap)
              </div>
              <button
                onClick={refreshSandboxes}
                disabled={isLoadingSandboxes}
                className="text-slate-400 hover:text-white flex items-center gap-1 text-[11px]"
              >
                <RefreshCw className={`w-3 h-3 ${isLoadingSandboxes ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
            {activeSandboxes.length === 0 ? (
              <p className="text-xs text-slate-500">No active sandboxes on Minikube.</p>
            ) : (
              <div className="space-y-1.5 font-mono text-[11px]">
                {activeSandboxes.map((s) => (
                  <div
                    key={s.name}
                    className="p-2 rounded bg-[#141722] border border-[#1e2433] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${s.name === deployedNamespace ? 'bg-teal-400 animate-pulse' : 'bg-slate-600'}`} />
                      <span className="font-bold text-white">{s.name}</span>
                      <span className="text-slate-500 text-[10px]">(age: {s.age_human}, TTL: {Math.round(s.ttl_remaining_seconds / 60)}m left)</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-400">{s.ready_pods}/{s.pods_count} pods</span>
                      <span className="text-slate-400">{s.cpu_millicores}m CPU / {s.memory_mib} MiB</span>
                      <button
                        onClick={() => handleDeleteSandbox(s.name)}
                        className="px-2 py-0.5 rounded bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-500/30 text-[10px] flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ════════════════ STEP 4 — RESILIENCE TESTS ════════════════ */}
      <div className={`console-card p-5 space-y-5 transition-opacity ${deployedNamespace ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
        <SectionHeader
          icon={<ShieldCheck className="w-4 h-4 text-amber-400" />}
          title="Step 4 — Run Resilience Tests"
          subtitle="Real in-cluster tests using 'hey' load generator and 100ms continuous probing pod kill. All verdicts strictly from measured data."
          badge={bothTestsDone ? 'Both tests complete ✓' : 'Run tests below'}
          badgeColor={bothTestsDone ? 'emerald' : 'amber'}
        />

        {/* Baseline Definition Callout */}
        <div className="p-3 rounded-lg bg-[#0e1118] border border-blue-500/20 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-blue-300 font-semibold flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-blue-400" />
              What "Baseline" Means
            </span>
            <button
              onClick={() => setShowThresholdConfig(!showThresholdConfig)}
              className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 font-mono"
            >
              <Settings className="w-3 h-3 text-amber-400" />
              {showThresholdConfig ? 'Hide Thresholds' : 'Configure Pass/Fail Thresholds'}
            </button>
          </div>
          <p className="text-slate-400 text-[11px] leading-relaxed">
            <strong>Baseline</strong> represents the normal steady-state capacity of a single healthy pod (approx. 10–25 RPS).
            The 3× test scales concurrency (15 client workers) against the Service to verify whether horizontal scaling,
            p95 latency, and memory limits survive the surge without OOM or throttling.
          </p>
        </div>

        {/* Configurable Thresholds Panel */}
        {showThresholdConfig && (
          <div className="p-3.5 rounded-lg bg-[#0e1118] border border-amber-500/30 space-y-3 text-xs font-mono">
            <div className="font-semibold text-amber-300 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-amber-400" />
              Configurable Pass/Fail Criteria
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Max p95 Latency Limit</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={thresholds.max_p95_latency_ms}
                    onChange={(e) => setThresholds({ ...thresholds, max_p95_latency_ms: parseFloat(e.target.value) || 200 })}
                    className="px-2 py-1 rounded bg-[#141722] border border-[#1e2433] text-white w-24 text-xs font-mono"
                  />
                  <span className="text-slate-500 text-[10px]">ms</span>
                </div>
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Max HTTP Error Rate Limit</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.5"
                    value={thresholds.max_error_rate_pct}
                    onChange={(e) => setThresholds({ ...thresholds, max_error_rate_pct: parseFloat(e.target.value) || 5.0 })}
                    className="px-2 py-1 rounded bg-[#141722] border border-[#1e2433] text-white w-24 text-xs font-mono"
                  />
                  <span className="text-slate-500 text-[10px]">%</span>
                </div>
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Max CPU Throttling Limit</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="1"
                    value={thresholds.max_cpu_throttling_pct}
                    onChange={(e) => setThresholds({ ...thresholds, max_cpu_throttling_pct: parseFloat(e.target.value) || 20.0 })}
                    className="px-2 py-1 rounded bg-[#141722] border border-[#1e2433] text-white w-24 text-xs font-mono"
                  />
                  <span className="text-slate-500 text-[10px]">%</span>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Test A: Dynamic Traffic Spike */}
          <TestCard
            title={`Test A — ${trafficTestMultiplier}× Traffic Spike`}
            description={`Sends ${trafficTestMultiplier}× baseline concurrency for ${trafficDuration}s. Measures RPS, p95 latency, error rate, CPU/mem, and cgroup throttling. Longer duration gives HPA time to react.`}
            buttonLabel={
              runningTest === 'traffic'
                ? `Running ${trafficTestMultiplier}× traffic test (${trafficDuration}s)…`
                : trafficResult
                ? `↺ Re-run ${trafficTestMultiplier}× Traffic Test`
                : `▶ Run ${trafficTestMultiplier}× Traffic Spike`
            }
            isRunning={runningTest === 'traffic'}
            isDisabled={!deployedNamespace || runningTest !== null}
            result={trafficResult}
            thresholds={thresholds}
            onRun={() => handleRunTest('traffic', trafficTestMultiplier)}
            headerExtra={
              <div className="flex flex-col gap-2">
                {/* Multiplier presets */}
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-slate-500 mr-1">Load:</span>
                  {[1.5, 3.0, 5.0, 10.0].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setTrafficTestMultiplier(m); }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                        trafficTestMultiplier === m
                          ? 'bg-blue-600 text-white border-blue-400 font-semibold'
                          : 'bg-[#141722] text-slate-400 border-[#1e2433] hover:text-white'
                      }`}
                    >
                      {m}×
                    </button>
                  ))}
                </div>
                {/* Duration presets */}
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-slate-500 mr-1">Duration:</span>
                  {[6, 15, 30, 60, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setTrafficDuration(d); }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                        trafficDuration === d
                          ? 'bg-amber-600 text-white border-amber-400 font-semibold'
                          : 'bg-[#141722] text-slate-400 border-[#1e2433] hover:text-white'
                      }`}
                    >
                      {d}s
                    </button>
                  ))}
                </div>
                {trafficDuration >= 30 && (
                  <p className="text-[10px] text-teal-400">
                    ✓ At {trafficDuration}s, HPA has time to react if CPU target is hit.
                  </p>
                )}
                {trafficDuration < 15 && (
                  <p className="text-[10px] text-amber-400">
                    ⚠ 6s is too short for HPA to fire. Use 30s+ to observe autoscaling.
                  </p>
                )}
              </div>
            }
          />

          {/* Test B: Pod Crash */}
          <TestCard
            title="Test B — Pod Crash & Continuous Probing"
            description="Probes the Service every 100ms during pod deletion. Measures exact downtime, dropped requests, time-to-Ready, and time-to-serving."
            buttonLabel={
              runningTest === 'pod_failure'
                ? 'Probing & watching recovery (10s)…'
                : podFailureResult
                ? '↺ Re-run Pod Failure Test'
                : '▶ Kill a Pod'
            }
            isRunning={runningTest === 'pod_failure'}
            isDisabled={!deployedNamespace || runningTest !== null}
            result={podFailureResult}
            thresholds={thresholds}
            onRun={() => handleRunTest('pod_failure', 1.0)}
          />
        </div>

        {testError && <ErrorBanner message={testError} />}

        {/* Bottom action row: Edit YAML | Proceed to Simulator */}
        {deployedNamespace && (
          <div className="pt-3 border-t border-[#1e2433] flex flex-col gap-3">
            {/* Primary: proceed to simulator */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-400">
                {bothTestsDone
                  ? 'Both tests completed. Proceed to the What-If Simulator seeded with these measurements.'
                  : 'You can proceed to the simulator with partial results. Run both tests for the best baseline.'}
              </p>
              <button
                onClick={handleProceedToSimulator}
                className="btn-console-primary text-xs flex items-center gap-1.5 flex-shrink-0"
              >
                <Zap className="w-3.5 h-3.5" />
                Proceed to What-If Simulator
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Secondary: edit YAML and re-test */}
            <div className="p-3 rounded-lg bg-[#0e1118] border border-[#1e2433] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="text-slate-400 leading-relaxed">
                <span className="font-semibold text-slate-300">Want to tweak the YAML and re-test?</span>
                {' '}Edit the manifest in Step 2 above. When validation passes, an amber
                <span className="text-amber-300"> "Re-deploy Updated YAML"</span> button appears automatically.
                Your test results will reset for the new deployment.
              </div>
              <button
                onClick={() => {
                  // Scroll Step 2 into view — the textarea is at the top of the pipeline
                  const el = document.querySelector('textarea');
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
                className="btn-console-secondary text-xs flex items-center gap-1.5 flex-shrink-0 whitespace-nowrap"
              >
                <FileCode className="w-3.5 h-3.5" />
                Go to YAML Editor ↑
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Sub-components ───────────────────────────────────────────────────────────

interface SectionHeaderProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge: string;
  badgeColor: 'emerald' | 'rose' | 'amber' | 'teal' | 'slate' | 'blue';
}

const badgeClasses: Record<SectionHeaderProps['badgeColor'], string> = {
  emerald: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20',
  rose:    'bg-rose-500/10    text-rose-300    border-rose-500/20',
  amber:   'bg-amber-500/10   text-amber-300   border-amber-500/20',
  teal:    'bg-teal-500/10    text-teal-300    border-teal-500/20',
  slate:   'bg-slate-800      text-slate-400   border-slate-700',
  blue:    'bg-blue-500/10    text-blue-300    border-blue-500/20',
};

const SectionHeader: React.FC<SectionHeaderProps> = ({ icon, title, subtitle, badge, badgeColor }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#1e2433] gap-2">
    <div className="flex items-center gap-2.5">
      <div className="w-8 h-8 rounded-lg bg-slate-800/60 flex items-center justify-center flex-shrink-0">
        {icon}
      </div>
      <div>
        <h2 className="text-xs font-semibold text-white uppercase tracking-wider">{title}</h2>
        <p className="text-[11px] text-slate-400 mt-0.5">{subtitle}</p>
      </div>
    </div>
    <span className={`text-[10px] font-mono px-2 py-0.5 rounded border flex-shrink-0 ${badgeClasses[badgeColor]}`}>
      {badge}
    </span>
  </div>
);

const ErrorBanner: React.FC<{ message: string }> = ({ message }) => (
  <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-rose-300 font-mono text-xs flex items-start gap-2">
    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0 mt-0.5" />
    <span>{message}</span>
  </div>
);

const PodCard: React.FC<{ pod: PodRecord }> = ({ pod }) => {
  const isBad = !pod.ready || pod.restarts > 0 || ['OOMKilled', 'CrashLoopBackOff', 'Error'].includes(pod.phase);
  return (
    <div className={`p-3 rounded border font-mono text-xs space-y-1.5 ${
      isBad ? 'bg-rose-950/20 border-rose-500/40' : 'bg-[#141722] border-[#1e2433]'
    }`}>
      <div className="flex justify-between items-center font-bold">
        <span className="truncate max-w-[170px] text-white text-[11px]" title={pod.name}>{pod.name}</span>
        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
          pod.ready ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
        }`}>{pod.phase}</span>
      </div>
      <div className="flex justify-between text-[11px] text-slate-400">
        <span>IP: {pod.ip}</span>
        <span className={pod.restarts > 0 ? 'text-amber-400 font-semibold' : ''}>
          {pod.restarts} restart{pod.restarts !== 1 ? 's' : ''}
        </span>
      </div>
      {pod.terminated_reason && (
        <div className="text-[10px] text-rose-400 font-semibold">
          Terminated: {pod.terminated_reason} (exit {pod.exit_code})
        </div>
      )}
    </div>
  );
};

interface TestCardProps {
  title: string;
  description: string;
  buttonLabel: string;
  isRunning: boolean;
  isDisabled: boolean;
  result: TestResult | null;
  thresholds?: {
    max_p95_latency_ms: number;
    max_error_rate_pct: number;
    max_cpu_throttling_pct: number;
  };
  onRun: () => void;
  headerExtra?: React.ReactNode;
}

const TestCard: React.FC<TestCardProps> = ({
  title, description, buttonLabel, isRunning, isDisabled, result, thresholds, onRun, headerExtra,
}) => (
  <div className="p-4 rounded-lg bg-[#0e1118] border border-[#1e2433] space-y-3">
    <div>
      <div className="flex justify-between items-center gap-2">
        <div className="text-xs font-semibold text-white">{title}</div>
        {headerExtra}
      </div>
      <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{description}</p>
    </div>

    <button
      onClick={onRun}
      disabled={isDisabled}
      className={`w-full py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        isRunning
          ? 'bg-blue-900/30 border-blue-500/30 text-blue-300'
          : 'bg-blue-600/15 hover:bg-blue-600/30 border-blue-500/30 text-blue-300'
      }`}
    >
      {isRunning
        ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> {buttonLabel}</>
        : <><Zap className="w-3.5 h-3.5" /> {buttonLabel}</>
      }
    </button>

    {result && (
      <div className="space-y-2">
        {/* Verdict */}
        <div className={`p-2.5 rounded border text-[11px] flex items-start gap-2 font-mono ${
          result.verdict === 'PASSED'
            ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200'
            : 'bg-rose-950/30 border-rose-500/30 text-rose-200'
        }`}>
          {result.verdict === 'PASSED'
            ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
            : <AlertTriangle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0 mt-0.5" />}
          <div>
            <div className="font-bold text-[10px] uppercase tracking-wider">{result.verdict}</div>
            <p className="font-sans text-[11px] mt-0.5 opacity-90 leading-relaxed">
              {result.verdict_explanation}
            </p>
          </div>
        </div>

        {/* Reproducible Load Parameters */}
        {result.scenario_type === 'traffic' && result.metrics.final_concurrency != null && (
          <div className="p-2 rounded bg-[#141722] border border-[#1e2433] text-[10px] font-mono text-slate-400 flex flex-wrap justify-between gap-1">
            <span>Concurrency: <strong className="text-white">{result.metrics.final_concurrency}</strong> ({result.traffic_multiplier}×, baseline {result.metrics.baseline_concurrency ?? 5})</span>
            <span>Duration: <strong className="text-white">{result.metrics.duration_seconds ?? 6}s</strong> | Target: <strong className="text-white">{result.metrics.target_qps ?? (result.metrics.final_concurrency * 25)} QPS</strong></span>
          </div>
        )}

        {/* Metrics grid */}
        <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
          {result.scenario_type === 'traffic' && (
            <>
              <MetricCell label="RPS"          value={`${result.metrics.requests_per_sec}`} unit="req/s" />
              <MetricCell
                label="p95 Latency"
                value={`${result.metrics.p95_latency_ms}`}
                unit="ms"
                highlight={result.metrics.p95_latency_ms > (thresholds?.max_p95_latency_ms ?? 200)}
              />
              <MetricCell
                label="Error Rate"
                value={`${result.metrics.error_rate_pct}`}
                unit="%"
                highlight={result.metrics.error_rate_pct > (thresholds?.max_error_rate_pct ?? 5)}
              />
              <MetricCell label="Peak CPU"     value={`${result.metrics.cpu_millicores}`}  unit="m"  />
              <MetricCell label="Peak Memory"  value={`${result.metrics.memory_mib}`}     unit="MiB" />
              <MetricCell
                label="CPU Throttling"
                value={`${result.metrics.cpu_throttling_pct ?? 0}`}
                unit="%"
                highlight={(result.metrics.cpu_throttling_pct ?? 0) > (thresholds?.max_cpu_throttling_pct ?? 20)}
              />
              {result.metrics.scaled_to_replicas != null &&
               result.metrics.initial_replicas != null &&
               result.metrics.scaled_to_replicas > result.metrics.initial_replicas ? (
                <MetricCell
                  label="HPA scaled to"
                  value={`${result.metrics.initial_replicas}→${result.metrics.scaled_to_replicas}`}
                  unit="pods"
                  highlight={false}
                />
              ) : (
                <MetricCell
                  label="Replicas"
                  value={`${result.metrics.initial_replicas ?? '—'}`}
                  unit="pods"
                />
              )}
            </>
          )}
          {result.scenario_type === 'pod_failure' && (
            <>
              <MetricCell
                label="Time to Ready"
                value={result.metrics.time_to_ready_sec != null ? `${result.metrics.time_to_ready_sec}` : (result.metrics.recovery_seconds != null ? `${result.metrics.recovery_seconds}` : 'Timeout')}
                unit="s"
                highlight={result.metrics.time_to_ready_sec == null && result.metrics.recovery_seconds == null}
              />
              <MetricCell
                label="Time to Serving"
                value={result.metrics.time_to_serving_sec != null ? `${result.metrics.time_to_serving_sec}` : 'None'}
                unit="s"
                highlight={result.metrics.time_to_serving_sec == null}
              />
              <MetricCell
                label="Measured Downtime"
                value={`${result.metrics.downtime_ms ?? 0}`}
                unit="ms"
                highlight={(result.metrics.downtime_ms ?? 0) > 0}
              />
              <MetricCell
                label="Dropped Requests"
                value={`${result.metrics.failed_probes ?? 0}`}
                unit={`/ ${result.metrics.total_probes ?? 0}`}
                highlight={(result.metrics.failed_probes ?? 0) > 0}
              />
            </>
          )}
        </div>

        {/* Sampling method note */}
        {result.metrics.sampling_method && (
          <div className="text-[10px] text-slate-500 font-mono px-1">
            Sampling: {result.metrics.sampling_method}
          </div>
        )}

        {/* HPA status if present */}
        {result.hpa && (
          <div className="text-[11px] font-mono text-slate-400 p-2 rounded bg-[#141722] border border-[#1e2433]">
            HPA: {result.hpa.current_replicas}/{result.hpa.max_replicas} replicas
            {result.hpa.desired_replicas != null && ` (desired: ${result.hpa.desired_replicas})`}
          </div>
        )}
      </div>
    )}
  </div>
);

const MetricCell: React.FC<{ label: string; value: string; unit: string; highlight?: boolean }> = ({
  label, value, unit, highlight,
}) => (
  <div className="p-2 rounded bg-[#141722] border border-[#1e2433]">
    <div className="text-[10px] text-slate-500 uppercase">{label}</div>
    <div className={`text-sm font-bold ${highlight ? 'text-rose-400' : 'text-white'}`}>
      {value} <span className="text-[10px] font-normal text-slate-400">{unit}</span>
    </div>
  </div>
);
