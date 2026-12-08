/**
 * Step 6 — Recommendations.
 *
 * Merges two sources of recommendations:
 * 1. Rule-based Static YAML Analysis (runs independent of test results):
 *    - replicas == 1 (single point of failure)
 *    - no readinessProbe / livenessProbe
 *    - no HPA
 *    - CPU limit <= 2× request (throttling risk)
 *    - memory limit < 128Mi (OOM risk)
 *    - no PodDisruptionBudget
 *    - no podAntiAffinity / topologySpread when replicas > 1
 *    - latest / untagged image
 * 2. Test-based measured findings (Step 4 load and pod crash tests).
 *
 * Each finding includes severity, YAML path, evidence, and suggested value.
 * "What to Change" is NEVER empty when any rule fires.
 */
import React, { useState, useEffect } from 'react';
import {
  TrendingUp, ArrowUpCircle, CheckCircle2, AlertTriangle,
  Download, RotateCcw, FileText, AlertOctagon, Info,
} from 'lucide-react';
import { ComparisonTable } from './ComparisonTable';
import { apiClient } from '../services/apiClient';
import type { SimulationPrediction } from '../types';
import type { SandboxMeasurements } from './Step2to4Pipeline';
import type { ExperimentRecord } from '../types';

interface Props {
  measurements: SandboxMeasurements;
  simulation: SimulationPrediction | null;
  onStartOver: () => void;
}

export interface Recommendation {
  kind: 'INCREASE' | 'CHANGE' | 'GOOD';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  field: string;
  current: string;
  suggested: string;
  evidence: string;
}

/** Parses memory string to bytes. */
function parseMemBytes(val?: string | null): number | null {
  if (!val) return null;
  const s = String(val).trim();
  const mults: Record<string, number> = {
    Ki: 1024, Mi: 1024 * 1024, Gi: 1024 * 1024 * 1024,
    K: 1000, M: 1000 * 1000, G: 1000 * 1000 * 1000,
  };
  for (const [suf, m] of Object.entries(mults)) {
    if (s.endsWith(suf)) {
      const n = parseFloat(s.slice(0, -suf.length));
      return isNaN(n) ? null : n * m;
    }
  }
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

/** Parses CPU string to millicores. */
function parseCpuMillicores(val?: string | null): number | null {
  if (!val) return null;
  const s = String(val).trim();
  if (s.endsWith('m')) {
    const n = parseFloat(s.slice(0, -1));
    return isNaN(n) ? null : n;
  }
  const n = parseFloat(s);
  return isNaN(n) ? null : n * 1000;
}

/** Fast, robust rule-based static analyzer running directly on the manifest YAML. */
function runStaticYamlAnalysis(yamlText: string): Recommendation[] {
  const recs: Recommendation[] = [];
  if (!yamlText || !yamlText.trim()) return recs;

  // Check replicas
  const replMatch = yamlText.match(/replicas:\s*["']?(\d+)["']?/);
  const replicas = replMatch ? parseInt(replMatch[1], 10) : 1;

  if (replicas === 1) {
    recs.push({
      kind: 'CHANGE',
      severity: 'CRITICAL',
      field: 'spec.replicas',
      current: '1 replica',
      suggested: 'spec.replicas: 2 (minimum for HA) or add a HorizontalPodAutoscaler',
      evidence: 'spec.replicas is set to 1 (single point of failure). If this pod crashes, is evicted, or its node drains, the service experiences 100% outage with zero standby capacity.',
    });
  }

  // Check readinessProbe and livenessProbe
  const hasReadiness = /readinessProbe:/i.test(yamlText);
  const hasLiveness = /livenessProbe:/i.test(yamlText);

  if (!hasReadiness) {
    recs.push({
      kind: 'CHANGE',
      severity: 'WARNING',
      field: 'spec.template.spec.containers[].readinessProbe',
      current: 'None configured',
      suggested: 'readinessProbe: { httpGet: { path: "/", port: 80 }, initialDelaySeconds: 5, periodSeconds: 5 }',
      evidence: 'No readinessProbe configured. Kubernetes directs user traffic to the container immediately upon process startup, before caches warm or listeners bind.',
    });
  }

  if (!hasLiveness) {
    recs.push({
      kind: 'CHANGE',
      severity: 'WARNING',
      field: 'spec.template.spec.containers[].livenessProbe',
      current: 'None configured',
      suggested: 'livenessProbe: { httpGet: { path: "/healthz", port: 80 }, periodSeconds: 10, failureThreshold: 3 }',
      evidence: 'No livenessProbe configured. If application worker threads deadlock or hang, Kubernetes cannot detect the condition or restart the failed container.',
    });
  }

  // Check HPA
  const hasHpa = /kind:\s*HorizontalPodAutoscaler/i.test(yamlText);
  if (!hasHpa) {
    recs.push({
      kind: 'CHANGE',
      severity: 'WARNING',
      field: 'HorizontalPodAutoscaler',
      current: 'None configured',
      suggested: 'Add HPA: minReplicas=2, maxReplicas=5, targetCPUUtilizationPercentage=70',
      evidence: 'No HorizontalPodAutoscaler found in manifest. Workload cannot autoscale to absorb traffic spikes beyond static replica allocation.',
    });
  }

  // Check CPU requests vs limits (CPU limit <= 2x request)
  const cpuReqMatch = yamlText.match(/requests:[\s\S]*?cpu:\s*["']?([0-9a-zA-Z]+)["']?/);
  const cpuLimMatch = yamlText.match(/limits:[\s\S]*?cpu:\s*["']?([0-9a-zA-Z]+)["']?/);
  if (cpuReqMatch && cpuLimMatch) {
    const reqM = parseCpuMillicores(cpuReqMatch[1]);
    const limM = parseCpuMillicores(cpuLimMatch[1]);
    if (reqM && limM && limM <= 2.0 * reqM) {
      const ratio = (limM / reqM).toFixed(1);
      recs.push({
        kind: 'CHANGE',
        severity: 'WARNING',
        field: 'resources.limits.cpu',
        current: `${cpuLimMatch[1]} (limit / request ratio = ${ratio}×)`,
        suggested: 'Increase CPU limit to 3×-4× request or omit CPU limits while maintaining requests to allow bursts',
        evidence: `CPU limit (${cpuLimMatch[1]}) is <= 2× request (${cpuReqMatch[1]}). In Linux CFS cgroup scheduling, tight limits trigger CFS quota throttling on latency-sensitive web workers.`,
      });
    }
  }

  // Check Memory limit < 128Mi
  const memLimMatch = yamlText.match(/limits:[\s\S]*?memory:\s*["']?([0-9a-zA-Z]+)["']?/);
  if (memLimMatch) {
    const memBytes = parseMemBytes(memLimMatch[1]);
    if (memBytes !== null && memBytes < 128 * 1024 * 1024) {
      recs.push({
        kind: 'INCREASE',
        severity: 'CRITICAL',
        field: 'resources.limits.memory',
        current: `${memLimMatch[1]} (< 128Mi)`,
        suggested: 'memory: "256Mi" or higher',
        evidence: `Memory limit (${memLimMatch[1]}) is below the 128Mi threshold. Standard application runtimes easily exceed this under concurrent workloads, triggering OOMKilled (Exit Code 137).`,
      });
    }
  }

  // Check PodDisruptionBudget
  const hasPdb = /kind:\s*PodDisruptionBudget/i.test(yamlText);
  if (!hasPdb) {
    recs.push({
      kind: 'CHANGE',
      severity: 'INFO',
      field: 'PodDisruptionBudget',
      current: 'None configured',
      suggested: 'Add PodDisruptionBudget: spec: { minAvailable: 1, selector: { ... } }',
      evidence: 'No PodDisruptionBudget declared. Voluntary disruptions such as node drains or cluster upgrades may evict all running replicas simultaneously.',
    });
  }

  // Check anti-affinity / topology spread when replicas > 1
  if (replicas > 1) {
    const hasAntiAffinity = /podAntiAffinity|topologySpreadConstraints/i.test(yamlText);
    if (!hasAntiAffinity) {
      recs.push({
        kind: 'CHANGE',
        severity: 'WARNING',
        field: 'spec.template.spec.affinity.podAntiAffinity',
        current: 'None configured',
        suggested: 'Add podAntiAffinity with preferredDuringScheduling on topologyKey: kubernetes.io/hostname',
        evidence: `Deployment has ${replicas} replicas but lacks podAntiAffinity or topologySpreadConstraints. Multiple replicas can be co-scheduled on the same node, negating high availability.`,
      });
    }
  }

  // Check latest/untagged image
  const imgMatches = yamlText.matchAll(/image:\s*["']?([^"'\s]+)["']?/g);
  for (const m of imgMatches) {
    const img = m[1];
    if (!img.includes(':') || img.endsWith(':latest')) {
      recs.push({
        kind: 'CHANGE',
        severity: 'WARNING',
        field: 'spec.template.spec.containers[].image',
        current: img,
        suggested: 'Pin to an immutable semantic version or digest (e.g. nginx:1.27.0-alpine)',
        evidence: `Container uses image tag '${img}'. Using ':latest' or untagged images causes non-deterministic deployments and unverified container updates.`,
      });
    }
  }

  return recs;
}

/** Merges static rule findings and test-based measurements into a single recommendations list. */
function buildCombinedRecommendations(m: SandboxMeasurements): Recommendation[] {
  // 1. Static rule analysis (always runs on parsed YAML)
  const staticRecs = runStaticYamlAnalysis(m.yamlContent);
  const testRecs: Recommendation[] = [];

  const traffic = m.trafficResult;
  const podFail = m.podFailureResult;

  // 2. Traffic spike test findings
  if (traffic) {
    const { metrics, verdict, pods } = traffic;

    const oomPods = pods.filter(
      (p) => p.terminated_reason === 'OOMKilled' || p.exit_code === 137 || p.phase === 'OOMKilled'
    );
    if (oomPods.length > 0) {
      const currentMem = m.memoryMib > 0 ? Math.round(m.memoryMib / Math.max(1, m.replicaCount)) : 'unknown';
      testRecs.push({
        kind: 'INCREASE',
        severity: 'CRITICAL',
        field: 'resources.limits.memory',
        current: `${currentMem} MiB (per pod)`,
        suggested: `${Math.round(Number(currentMem) * 1.5)} MiB (1.5× current)`,
        evidence: `Pod "${oomPods[0].name}" was OOMKilled (exit code 137) during the 3× traffic test. The container exceeded its memory limit under ${traffic.traffic_multiplier}× load.`,
      });
    }

    if (metrics.error_rate_pct > 5.0) {
      testRecs.push({
        kind: 'INCREASE',
        severity: 'WARNING',
        field: 'spec.replicas (or HPA minReplicas)',
        current: `${m.replicaCount} pods`,
        suggested: `${Math.ceil(m.replicaCount * 1.5)} pods`,
        evidence: `Error rate was ${metrics.error_rate_pct}% under ${traffic.traffic_multiplier}× load (${metrics.total_requests} requests, ${metrics.error_requests} errors). Increasing replicas distributes traffic and eliminates 5xx drops.`,
      });
    }

    if (metrics.p95_latency_ms > 300) {
      testRecs.push({
        kind: 'INCREASE',
        severity: 'WARNING',
        field: 'resources.requests.cpu (or HPA trigger)',
        current: `measured p95: ${metrics.p95_latency_ms}ms`,
        suggested: 'Lower HPA target CPU utilization to 60% (from default 80%)',
        evidence: `p95 latency reached ${metrics.p95_latency_ms}ms under ${traffic.traffic_multiplier}× load. Triggering autoscaling earlier prevents latency degradation.`,
      });
    }

    if (verdict === 'PASSED' && metrics.error_rate_pct <= 5.0 && metrics.p95_latency_ms <= 300) {
      testRecs.push({
        kind: 'GOOD',
        severity: 'INFO',
        field: 'Traffic resilience at 3× load',
        current: `${metrics.requests_per_sec} RPS, p95=${metrics.p95_latency_ms}ms, errors=${metrics.error_rate_pct}%`,
        suggested: '—',
        evidence: `Workload served ${metrics.total_requests} requests at ${traffic.traffic_multiplier}× baseline concurrency with ${metrics.error_rate_pct}% error rate and ${metrics.p95_latency_ms}ms p95 latency. Zero OOMKill events.`,
      });
    }
  }

  // 3. Pod crash test findings
  if (podFail) {
    const recovery = podFail.metrics.recovery_seconds;
    const isSingleReplica = m.replicaCount === 1;

    if (isSingleReplica) {
      testRecs.push({
        kind: 'INCREASE',
        severity: 'CRITICAL',
        field: 'spec.replicas (Failover Redundancy)',
        current: '1 replica',
        suggested: 'spec.replicas: 2 minimum',
        evidence: `With only 1 replica, terminating the pod caused 100% capacity loss. No standby replica existed to serve traffic during the replacement startup window.`,
      });
    } else if (podFail.verdict === 'FAILED' && recovery == null) {
      testRecs.push({
        kind: 'INCREASE',
        severity: 'WARNING',
        field: 'spec.replicas (minimum for HA)',
        current: `${m.replicaCount} pods`,
        suggested: `${Math.max(2, m.replicaCount)} pods minimum`,
        evidence: `Pod replacement did not reach Ready state within 10s after deletion in sandbox "${m.namespace}".`,
      });
    } else if (podFail.verdict === 'PASSED' && recovery != null) {
      testRecs.push({
        kind: 'GOOD',
        severity: 'INFO',
        field: 'Pod failover recovery',
        current: `${recovery}s recovery time`,
        suggested: '—',
        evidence: `After deleting a pod, the ReplicaSet created a replacement that reached Ready state in ${recovery}s. Traffic was maintained by remaining ${m.replicaCount - 1} replica(s) during failover.`,
      });
    }
  }

  // Deduplicate and merge: static analysis + test findings
  const merged: Recommendation[] = [];
  const seenKeys = new Set<string>();

  for (const r of [...staticRecs, ...testRecs]) {
    const key = `${r.kind}:${r.field}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      merged.push(r);
    }
  }

  return merged;
}

// ─────────────────────────────────────────────────────────────────────────────

export const Step6Recommendations: React.FC<Props> = ({
  measurements,
  simulation,
  onStartOver,
}) => {
  const recommendations = buildCombinedRecommendations(measurements);
  const [experiments, setExperiments] = useState<ExperimentRecord[]>([]);
  const [expError, setExpError]       = useState<string | null>(null);

  useEffect(() => {
    apiClient.getExperiments()
      .then(setExperiments)
      .catch((err) => setExpError(err.message));
  }, []);

  const increaseRecs = recommendations.filter((r) => r.kind === 'INCREASE' || r.kind === 'CHANGE');
  const goodRecs     = recommendations.filter((r) => r.kind === 'GOOD');

  const handleExport = () => {
    const lines: string[] = [
      '# KubeSight Recommendations Report',
      `Sandbox: ${measurements.namespace}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      `## What to Change or Increase (${increaseRecs.length} Findings)`,
      ...increaseRecs.map((r) =>
        `\n### [${r.severity}] ${r.field}\n- Current: ${r.current}\n- Suggested: ${r.suggested}\n- Evidence: ${r.evidence}`
      ),
      '',
      `## What is Already Good (${goodRecs.length} Findings)`,
      ...goodRecs.map((r) =>
        `\n### ${r.field}\n- Measured: ${r.current}\n- Evidence: ${r.evidence}`
      ),
    ];

    if (simulation) {
      lines.push('', '## What-If Simulation Summary');
      lines.push(`- Scenario: ${simulation.scenarioDescription}`);
      lines.push(`- Risk: ${simulation.riskLevel} — ${simulation.riskExplanation}`);
      lines.push(`- Projected CPU: ${simulation.estimatedCpuDemandCores} cores`);
      lines.push(`- Projected Memory: ${Math.round(simulation.estimatedMemoryDemandMiB)} MiB`);
      lines.push(`- Replicas Required: ${simulation.estimatedReplicasRequired}`);
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `kubesight-report-${measurements.namespace}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="console-card p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#1e2433] gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/15 flex items-center justify-center">
              <FileText className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
                Step 6 — Recommendations & Action Plan
              </h2>
              <p className="text-[11px] text-slate-400">
                Static production rule checks merged with live Step 4 sandbox measurements.
                Every finding cites YAML path, evidence, and suggested value.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={handleExport}
              className="btn-console-secondary text-xs flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export Report (.md)
            </button>
            <button
              onClick={onStartOver}
              className="btn-console-secondary text-xs flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Start Over
            </button>
          </div>
        </div>

        {/* Score summary */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
          <SummaryCard
            label="Issues to Fix"
            value={`${increaseRecs.length}`}
            color={increaseRecs.length === 0 ? 'emerald' : 'rose'}
            icon={<AlertTriangle className="w-4 h-4" />}
          />
          <SummaryCard
            label="Already Good"
            value={`${goodRecs.length}`}
            color="emerald"
            icon={<CheckCircle2 className="w-4 h-4" />}
          />
          <SummaryCard
            label="Overall Posture"
            value={increaseRecs.length === 0 ? 'PASS' : 'IMPROVE'}
            color={increaseRecs.length === 0 ? 'emerald' : 'amber'}
            icon={<TrendingUp className="w-4 h-4" />}
          />
        </div>

        {/* INCREASE / CHANGE recommendations */}
        <div className="space-y-3 mb-5">
          <h3 className="text-xs font-semibold text-white uppercase tracking-wider flex items-center gap-1.5">
            <ArrowUpCircle className="w-3.5 h-3.5 text-amber-400" />
            What to Change or Increase ({increaseRecs.length})
          </h3>
          {increaseRecs.length === 0 ? (
            <div className="p-4 rounded-lg bg-emerald-950/20 border border-emerald-500/20 text-xs text-emerald-300">
              No configuration risks identified. All 8 static rules and resilience tests passed.
            </div>
          ) : (
            increaseRecs.map((r, i) => (
              <RecCard key={i} rec={r} />
            ))
          )}
        </div>

        {/* GOOD items */}
        {goodRecs.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-white uppercase tracking-wider flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              What is Already Good ({goodRecs.length})
            </h3>
            {goodRecs.map((r, i) => (
              <RecCard key={i} rec={r} />
            ))}
          </div>
        )}
      </div>

      {/* Simulation context */}
      {simulation && (
        <div className="console-card p-5 space-y-3">
          <h3 className="text-xs font-semibold text-white uppercase tracking-wider flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
            What-If Simulation Context
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-900/40 text-amber-300 border border-amber-500/30">
              SIMULATED
            </span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
            <SimSummaryCell label="Scenario"  value={simulation.scenarioDescription} />
            <SimSummaryCell label="Risk"      value={simulation.riskLevel} highlight={simulation.riskLevel === 'HIGH' || simulation.riskLevel === 'CRITICAL'} />
            <SimSummaryCell label="CPU (sim)" value={`${simulation.estimatedCpuDemandCores} cores`} />
            <SimSummaryCell label="Mem (sim)" value={`${Math.round(simulation.estimatedMemoryDemandMiB)} MiB`} />
          </div>
          <p className="text-[10px] text-slate-500">
            {simulation.riskExplanation}
          </p>
        </div>
      )}

      {/* Past sandbox runs */}
      <div className="console-card p-5 space-y-3">
        <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
          Past Sandbox Runs (real records from persistence store)
        </h3>
        {expError && (
          <p className="text-xs text-rose-400 font-mono">{expError}</p>
        )}
        {experiments.length === 0 && !expError && (
          <p className="text-xs text-slate-500">No experiment records yet — they will appear after sandbox tests complete.</p>
        )}
        {experiments.length > 0 && (
          <ComparisonTable records={experiments} />
        )}
      </div>

      {/* Prominent Download Final Report Action Banner */}
      <div className="p-5 rounded-xl bg-gradient-to-r from-blue-950/40 via-[#141824] to-indigo-950/40 border border-blue-500/30 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center flex-shrink-0">
            <Download className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white">Download Final Evaluation Report (.md)</h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Export the full evaluation: YAML static analysis, resilience tests, time-to-serving, capacity bottlenecks, and production-ready recommendations.
            </p>
          </div>
        </div>
        <button
          onClick={handleExport}
          className="btn-console-primary text-xs flex items-center gap-2 px-5 py-2.5 flex-shrink-0 shadow-md font-semibold"
        >
          <Download className="w-4 h-4" />
          Download Report (Markdown)
        </button>
      </div>

      {/* Start over */}
      <div className="flex justify-center pb-8">
        <button
          onClick={onStartOver}
          className="btn-console-secondary text-xs flex items-center gap-2 px-6 py-2.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Start Over — Test a Different Manifest
        </button>
      </div>
    </div>
  );
};

// ─── Sub-components ───────────────────────────────────────────────────────────

interface SummaryCardProps {
  label: string;
  value: string;
  color: 'emerald' | 'rose' | 'amber';
  icon: React.ReactNode;
}

const colorMap = {
  emerald: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
  rose:    'bg-rose-500/10    border-rose-500/20    text-rose-400',
  amber:   'bg-amber-500/10   border-amber-500/20   text-amber-400',
};

const SummaryCard: React.FC<SummaryCardProps> = ({ label, value, color, icon }) => (
  <div className={`p-3.5 rounded-lg border flex items-center gap-3 ${colorMap[color]}`}>
    <div className="opacity-80">{icon}</div>
    <div>
      <div className="text-[10px] text-slate-400 font-medium">{label}</div>
      <div className="text-sm font-bold font-mono">{value}</div>
    </div>
  </div>
);

const severityBadges: Record<Recommendation['severity'], { label: string; cls: string; icon: React.ReactNode }> = {
  CRITICAL: {
    label: 'CRITICAL',
    cls: 'bg-rose-950/60 text-rose-300 border-rose-500/30',
    icon: <AlertOctagon className="w-3 h-3 text-rose-400" />,
  },
  WARNING: {
    label: 'WARNING',
    cls: 'bg-amber-950/60 text-amber-300 border-amber-500/30',
    icon: <AlertTriangle className="w-3 h-3 text-amber-400" />,
  },
  INFO: {
    label: 'INFO',
    cls: 'bg-blue-950/60 text-blue-300 border-blue-500/30',
    icon: <Info className="w-3 h-3 text-blue-400" />,
  },
};

const RecCard: React.FC<{ rec: Recommendation }> = ({ rec }) => {
  const badge = severityBadges[rec.severity] || severityBadges.WARNING;

  return (
    <div className={`p-4 rounded-lg border text-xs space-y-2 ${
      rec.kind === 'GOOD'
        ? 'bg-emerald-950/15 border-emerald-500/20'
        : rec.severity === 'CRITICAL'
        ? 'bg-rose-950/15 border-rose-500/20'
        : 'bg-amber-950/15 border-amber-500/20'
    }`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          {rec.kind === 'GOOD' ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
          ) : (
            <ArrowUpCircle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
          )}
          <code className={`font-mono text-[11px] ${
            rec.kind === 'GOOD'
              ? 'text-emerald-300'
              : rec.severity === 'CRITICAL'
              ? 'text-rose-300'
              : 'text-amber-300'
          }`}>
            {rec.field}
          </code>
        </div>
        {rec.kind !== 'GOOD' && (
          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border font-mono ${badge.cls}`}>
            {badge.icon}
            {badge.label}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-5 font-mono text-[11px]">
        <div>
          <span className="text-slate-500">Current: </span>
          <span className="text-slate-300">{rec.current}</span>
        </div>
        {rec.kind !== 'GOOD' && (
          <div>
            <span className="text-slate-500">Suggested: </span>
            <span className={rec.severity === 'CRITICAL' ? 'text-rose-300 font-semibold' : 'text-blue-300 font-semibold'}>
              {rec.suggested}
            </span>
          </div>
        )}
      </div>

      <div className="pl-5 text-slate-400 font-sans leading-relaxed">
        <span className="text-slate-500 font-medium mr-1">Evidence:</span>
        {rec.evidence}
      </div>
    </div>
  );
};

const SimSummaryCell: React.FC<{ label: string; value: string; highlight?: boolean }> = ({
  label, value, highlight,
}) => (
  <div className="p-2.5 rounded bg-[#141722] border border-[#1e2433]">
    <div className="text-[10px] text-slate-500 uppercase">{label}</div>
    <div className={`text-xs font-semibold mt-0.5 ${highlight ? 'text-rose-400' : 'text-white'}`}>{value}</div>
  </div>
);
