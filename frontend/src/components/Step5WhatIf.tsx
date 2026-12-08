/**
 * Step 5 — What-If Simulator.
 *
 * Uses the real values measured in Step 4 and seeded from the user's YAML.
 * Calls the backend SimulationEngine (never the old client-side fallback).
 * Results are clearly labeled "SIMULATED" vs measurements labeled "MEASURED".
 * Offers a "Verify in sandbox" button that re-runs the actual test.
 *
 * The SimulationEngine formulas and constants are fully documented and exposed
 * in the UI so there is no hidden magic or unexplained overhead constants.
 */
import React, { useState, useEffect } from 'react';
import {
  Sliders, Zap, Loader2, AlertTriangle, CheckCircle2,
  TrendingUp, FlaskConical, ArrowRight, BookOpen
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { apiClient } from '../services/apiClient';
import type { SimulationPrediction, FailureScenarioType } from '../types';
import type { SandboxMeasurements } from './Step2to4Pipeline';

interface Props {
  measurements: SandboxMeasurements;
  onProceedToReport: (prediction: SimulationPrediction | null) => void;
  /** Called when user wants to re-verify a what-if in the sandbox */
  onVerifyInSandbox?: (multiplier: number, scenario: FailureScenarioType) => void;
}

/** Parses resources and replicas directly from the user's YAML */
function parseYamlSeed(yaml: string) {
  let replicas = 2;
  let memoryMib = 256;
  let cpuCores = 0.5;

  if (!yaml) return { replicas, memoryMib, cpuCores };

  const repMatch = yaml.match(/replicas:\s*(\d+)/i);
  if (repMatch) replicas = parseInt(repMatch[1], 10);

  const memMatch = yaml.match(/(?:limits|requests):\s*[\r\n\s]+(?:[^\r\n]+[\r\n\s]+)*?memory:\s*["']?(\d+)([a-zA-Z]+)?["']?/i);
  if (memMatch) {
    const val = parseInt(memMatch[1], 10);
    const unit = (memMatch[2] || '').toLowerCase();
    if (unit.startsWith('gi')) memoryMib = val * 1024;
    else if (unit.startsWith('mi')) memoryMib = val;
    else if (unit.startsWith('ki')) memoryMib = Math.max(16, Math.round(val / 1024));
    else memoryMib = Math.max(16, Math.round(val / (1024 * 1024)));
  }

  const cpuMatch = yaml.match(/(?:limits|requests):\s*[\r\n\s]+(?:[^\r\n]+[\r\n\s]+)*?cpu:\s*["']?(\d+)([a-zA-Z]+)?["']?/i);
  if (cpuMatch) {
    const val = parseInt(cpuMatch[1], 10);
    const unit = (cpuMatch[2] || '').toLowerCase();
    if (unit.startsWith('m')) cpuCores = val / 1000.0;
    else cpuCores = val;
  }

  return { replicas, memoryMib, cpuCores };
}

const roundTo1 = (n: number) => Math.round(n * 10) / 10;

export const Step5WhatIf: React.FC<Props> = ({
  measurements,
  onProceedToReport,
  onVerifyInSandbox,
}) => {
  const yamlSeed = parseYamlSeed(measurements.yamlContent);

  // ── Parameters — seeded directly from YAML and real measurements
  const [trafficMultiplier, setTrafficMultiplier] = useState<number>(3.0);
  const [failureScenario, setFailureScenario]     = useState<FailureScenarioType>('none');
  const [memoryPerReplica, setMemoryPerReplica]   = useState<number>(yamlSeed.memoryMib || 64);
  const [replicaCount, setReplicaCount]           = useState<number>(
    measurements.replicaCount || yamlSeed.replicas || 1
  );

  // ── Simulation state
  const [prediction, setPrediction] = useState<SimulationPrediction | null>(null);
  const [isRunning, setIsRunning]   = useState(false);
  const [simError, setSimError]     = useState<string | null>(null);

  // Automatically recompute simulation with debounce when any parameter changes
  useEffect(() => {
    const timer = setTimeout(() => {
      runSimulation();
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trafficMultiplier, failureScenario, memoryPerReplica, replicaCount]);

  const runSimulation = async () => {
    setIsRunning(true);
    setSimError(null);
    try {
      const baselineRps = measurements.trafficResult?.metrics.requests_per_sec || Math.max(10, replicaCount * 25);
      const measuredWs = measurements.memoryMib > 0
        ? roundTo1(measurements.memoryMib / Math.max(1, measurements.replicaCount))
        : undefined;

      const result = await apiClient.runSimulation(
        {
          trafficMultiplier,
          failureScenario,
          memoryPerReplicaMiB: memoryPerReplica,
        },
        {
          current_replica_count: replicaCount,
          baseline_traffic_rps: baselineRps,
          available_cluster_cpu: 4.0,
          available_cluster_memory_mib: 8192.0,
          measured_working_set_mib: measuredWs,
        }
      );
      setPrediction(result);
    } catch (err: any) {
      setSimError(err.message ?? 'Simulation request failed');
    } finally {
      setIsRunning(false);
    }
  };

  const measuredRPS     = measurements.trafficResult?.metrics.requests_per_sec ?? null;
  const measuredP95     = measurements.trafficResult?.metrics.p95_latency_ms ?? null;
  const measuredRecover = measurements.podFailureResult?.metrics.time_to_ready_sec ?? measurements.podFailureResult?.metrics.recovery_seconds ?? null;
  const measuredServing = measurements.podFailureResult?.metrics.time_to_serving_sec ?? null;

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="console-card p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#1e2433] gap-2 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/15 flex items-center justify-center">
              <Sliders className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
                Step 5 — What-If Simulator
              </h2>
              <p className="text-[11px] text-slate-400">
                Parameters are seeded from your YAML (<code className="text-blue-300 font-mono">{yamlSeed.memoryMib}MiB</code>, <code className="text-blue-300 font-mono">{yamlSeed.replicas} repls</code>) and Step 4 tests.
                <span className="ml-2 text-amber-400">SIMULATED results use the backend SimulationEngine math.</span>
              </p>
            </div>
          </div>
        </div>

        {/* Measured baseline callout */}
        <div className="p-3 rounded-lg bg-[#0e1118] border border-teal-500/20 text-xs space-y-2 mb-5">
          <div className="text-teal-400 font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Measured Baseline from Step 4 (sandbox: {measurements.namespace})
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px]">
            <div>
              <span className="text-slate-500 block">3× Traffic RPS</span>
              <span className="text-white font-semibold">{measuredRPS != null ? `${measuredRPS} req/s` : 'N/A'}</span>
            </div>
            <div>
              <span className="text-slate-500 block">p95 Latency</span>
              <span className="text-white font-semibold">{measuredP95 != null ? `${measuredP95} ms` : 'N/A'}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Pod Time-to-Ready</span>
              <span className="text-white font-semibold">
                {measuredRecover != null ? `${measuredRecover}s` : 'N/A'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Time-to-Serving</span>
              <span className="text-white font-semibold">
                {measuredServing != null ? `${measuredServing}s` : 'N/A'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Memory (measured)</span>
              <span className="text-white font-semibold">{measurements.memoryMib > 0 ? `${measurements.memoryMib} MiB` : 'N/A'}</span>
            </div>
          </div>
        </div>

        {/* Parameter controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Traffic Multiplier */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-xs font-medium text-slate-300">Traffic Multiplier</label>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-blue-600/20 text-blue-300 border border-blue-500/30">
                {trafficMultiplier.toFixed(1)}×
              </span>
            </div>
            <input
              type="range" min={0.5} max={20.0} step={0.5}
              value={trafficMultiplier}
              onChange={(e) => setTrafficMultiplier(parseFloat(e.target.value))}
              className="w-full"
            />
            <div className="flex gap-1.5 flex-wrap">
              {[1.0, 2.0, 3.0, 4.0, 5.0, 10.0, 15.0, 20.0].map((v) => (
                <button
                  key={v}
                  onClick={() => setTrafficMultiplier(v)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                    trafficMultiplier === v
                      ? 'bg-blue-600 text-white border-blue-500 font-semibold shadow-sm'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  {v}×
                </button>
              ))}
            </div>
          </div>

          {/* Failure Scenario */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-300">Failure Scenario</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'none', label: 'Healthy', desc: 'No chaos' },
                { id: 'pod_failure', label: 'Pod Crash', desc: 'Restart surge' },
                { id: 'node_failure', label: 'Node Loss', desc: 'Rescheduling' },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setFailureScenario(s.id as FailureScenarioType)}
                  className={`p-2 rounded text-left border transition-colors ${
                    failureScenario === s.id
                      ? 'bg-blue-600/20 border-blue-500/40 text-blue-200'
                      : 'bg-[#0e1118] border-[#1e2433] text-slate-400 hover:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold">{s.label}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{s.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Memory Per Replica */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-xs font-medium text-slate-300">Memory per Replica (from YAML)</label>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-blue-600/20 text-blue-300 border border-blue-500/30">
                {memoryPerReplica} MiB
              </span>
            </div>
            <input
              type="range" min={16} max={2048} step={16}
              value={memoryPerReplica}
              onChange={(e) => setMemoryPerReplica(parseInt(e.target.value, 10))}
              className="w-full"
            />
            <div className="flex gap-1.5">
              {[64, 128, 256, 512, 1024].map((v) => (
                <button
                  key={v}
                  onClick={() => setMemoryPerReplica(v)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    memoryPerReplica === v
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  {v}M
                </button>
              ))}
            </div>
          </div>

          {/* Replica Count */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-xs font-medium text-slate-300">Replica Count</label>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-blue-600/20 text-blue-300 border border-blue-500/30">
                {replicaCount} pods
              </span>
            </div>
            <input
              type="range" min={1} max={16} step={1}
              value={replicaCount}
              onChange={(e) => setReplicaCount(parseInt(e.target.value, 10))}
              className="w-full"
            />
            <div className="flex gap-1.5">
              {[1, 2, 4, 8].map((v) => (
                <button
                  key={v}
                  onClick={() => setReplicaCount(v)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    replicaCount === v
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  {v} pods
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Single-pod warning */}
        {replicaCount === 1 && trafficMultiplier > 2 && (
          <div className="mt-4 p-3 rounded-lg bg-amber-950/30 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
            <span>
              <strong>Single-pod workload:</strong> At {trafficMultiplier.toFixed(1)}× traffic a single pod
              with no autoscaler will almost certainly fail — not because of a bug, but because it is a
              fundamental capacity limit. The simulation still runs; set replicas ≥ 2 or add HPA to see
              how headroom changes.
            </span>
          </div>
        )}

        {/* Run simulation button */}
        <div className="mt-5 flex justify-end">
          <button
            onClick={runSimulation}
            disabled={isRunning}
            className="btn-console-primary text-xs flex items-center gap-1.5"
          >
            {isRunning ? (
              <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Simulating…</>
            ) : (
              <><Zap className="w-3.5 h-3.5" /> Recompute Simulation</>
            )}
          </button>
        </div>

        {simError && (
          <div className="mt-3 p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-rose-300 font-mono text-xs flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0 mt-0.5" />
            <span>{simError}</span>
          </div>
        )}
      </div>

      {/* Simulation Results */}
      {prediction && (
        <div className="console-card p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#1e2433] gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
                  Simulation Outcome
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                  SIMULATED (not measured)
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {prediction.scenarioDescription}
              </p>
            </div>
            <RiskBadge level={prediction.riskLevel} />
          </div>

          {/* Metric cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SimCard
              label="CPU Demand"
              value={`${prediction.estimatedCpuDemandCores}`}
              unit="cores"
              baseline={`baseline: ${prediction.baselineCpuCores} cores`}
              highlight={prediction.estimatedCpuDemandCores > 3.2}
            />
            <SimCard
              label="Memory Demand"
              value={`${prediction.estimatedMemoryDemandMiB}`}
              unit="MiB"
              baseline={`baseline: ${prediction.baselineMemoryMiB} MiB`}
              highlight={prediction.estimatedMemoryDemandMiB > 6500}
            />
            <SimCard
              label="Replicas Needed"
              value={`${prediction.estimatedReplicasRequired}`}
              unit="pods"
              baseline={`baseline: ${prediction.baselineReplicas} pods`}
              highlight={prediction.estimatedReplicasRequired > replicaCount}
            />
            <SimCard
              label="Cluster Utilization"
              value={`${prediction.capacityUtilizationPercent}`}
              unit="%"
              baseline="cluster limit 100%"
              highlight={prediction.capacityUtilizationPercent > 80}
            />
          </div>

          {/* Comparison Bar Chart */}
          <div className="p-4 rounded-lg bg-[#0e1118] border border-[#1e2433] space-y-2">
            <div className="text-xs font-semibold text-white flex items-center gap-2">
              <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
              Baseline vs Predicted Resource Demand
            </div>
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={prediction.chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <XAxis dataKey="metric" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#141722', border: '1px solid #1e2433', fontSize: 11 }}
                    labelStyle={{ color: '#ffffff' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
                  <Bar dataKey="baseline"  name="Baseline"  fill="#3b82f6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="predicted" name="Predicted" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Risk Explanation */}
          <div className="p-3 rounded-lg bg-[#0e1118] border border-[#1e2433] text-xs space-y-1">
            <span className="text-slate-400 font-medium block">Risk Assessment:</span>
            <p className="text-slate-300 leading-relaxed">{prediction.riskExplanation}</p>
          </div>

          {/* Bottlenecks */}
          {prediction.potentialBottlenecks.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-300">Detected bottlenecks:</p>
              {prediction.potentialBottlenecks.map((b, i) => (
                <div key={i} className="flex items-start gap-2 text-[11px] text-amber-200 p-2 rounded bg-amber-950/20 border border-amber-500/20">
                  <AlertTriangle className="w-3 h-3 text-amber-400 flex-shrink-0 mt-0.5" />
                  {b}
                </div>
              ))}
            </div>
          )}

          {/* SimulationEngine Formulas & Documented Constants */}
          <div className="p-3.5 rounded-lg bg-[#0e1118] border border-[#1e2433] space-y-2 text-xs">
            <div className="flex items-center gap-2 text-slate-300 font-semibold text-[11px] uppercase tracking-wider">
              <BookOpen className="w-3.5 h-3.5 text-blue-400" />
              Documented Simulation Engine Constants & Formulas
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono text-slate-400">
              <div className="p-2 rounded bg-[#141722] border border-[#1e2433]">
                <div className="text-blue-300 font-bold">PER_REPLICA_RPS_CAPACITY: 110.0 req/s</div>
                <div className="text-[10px] text-slate-500 mt-0.5">Saturation capacity before p95 latency degrades past 200ms threshold.</div>
              </div>
              <div className="p-2 rounded bg-[#141722] border border-[#1e2433]">
                <div className="text-blue-300 font-bold">PER_POD_BASELINE_CPU: 0.28 cores</div>
                <div className="text-[10px] text-slate-500 mt-0.5">Quiescent CPU overhead of container runtime and application event loop.</div>
              </div>
              <div className="p-2 rounded bg-[#141722] border border-[#1e2433]">
                <div className="text-blue-300 font-bold">WORKING_SET_RATIO: 0.65 (65%)</div>
                <div className="text-[10px] text-slate-500 mt-0.5">Expected RSS memory occupancy relative to container memory limit.</div>
              </div>
              <div className="p-2 rounded bg-[#141722] border border-[#1e2433]">
                <div className="text-blue-300 font-bold">SYSTEM_OVERHEAD_MEM: 0.0 MiB</div>
                <div className="text-[10px] text-slate-500 mt-0.5">Arbitrary +200 MiB constant removed. Memory is strictly derived from workload limits.</div>
              </div>
            </div>
            <div className="p-2 rounded bg-[#141722] border border-[#1e2433] text-[10px] font-mono text-slate-400 space-y-1">
              <div><span className="text-amber-300">CPU Formula:</span> estimated_cpu = (baseline_replicas * 0.28) * (traffic_multiplier ^ 0.95) + failover_penalty</div>
              <div><span className="text-amber-300">Memory Formula:</span> estimated_mem = estimated_replicas * (measured_working_set * traffic_multiplier ^ 0.20) [ceiling = {replicaCount * memoryPerReplica} MiB]</div>
            </div>
          </div>

          {/* Verify in sandbox */}
          {onVerifyInSandbox && (
            <div className="p-3 rounded-lg bg-[#0e1118] border border-blue-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-400">
                <FlaskConical className="w-3.5 h-3.5 text-blue-400" />
                Want to verify these predictions against the real sandbox?
              </div>
              <button
                onClick={() => onVerifyInSandbox(trafficMultiplier, failureScenario)}
                className="btn-console-secondary text-xs flex items-center gap-1.5"
              >
                <Zap className="w-3.5 h-3.5" />
                Verify in Sandbox ({trafficMultiplier.toFixed(1)}× {failureScenario})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Proceed to Recommendations */}
      <div className="flex justify-end">
        <button
          onClick={() => onProceedToReport(prediction)}
          className="btn-console-primary text-xs flex items-center gap-2"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          Proceed to Recommendations & Final Report
        </button>
      </div>
    </div>
  );
};

// ─── Sub-components ───────────────────────────────────────────────────────────

const RiskBadge: React.FC<{ level: string }> = ({ level }) => {
  const cls = level === 'LOW'
    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
    : level === 'MODERATE'
    ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
    : level === 'HIGH'
    ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
    : 'bg-rose-500/10 text-rose-300 border-rose-500/30';
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-medium border ${cls}`}>
      Risk: {level}
    </span>
  );
};

interface SimCardProps {
  label: string;
  value: string;
  unit: string;
  baseline: string;
  highlight?: boolean;
}

const SimCard: React.FC<SimCardProps> = ({ label, value, unit, baseline, highlight }) => (
  <div className="p-3.5 rounded-lg bg-[#141722] border border-[#1e2433] relative">
    <span className="absolute top-2 right-2 text-[9px] font-mono text-amber-500 uppercase tracking-wider">sim</span>
    <div className="text-xs text-slate-400 mb-1">{label}</div>
    <div className="flex items-baseline gap-1.5">
      <span className={`text-xl font-bold font-mono ${highlight ? 'text-rose-400' : 'text-white'}`}>{value}</span>
      <span className="text-xs text-slate-500">{unit}</span>
    </div>
    <div className="text-[10px] text-slate-500 mt-1 font-mono">{baseline}</div>
  </div>
);
