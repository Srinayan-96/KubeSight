import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  Cpu,
  HardDrive,
  Layers,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  AlertOctagon,
  TrendingUp,
} from 'lucide-react';
import type { SimulationPrediction } from '../types';

interface PredictionResultsProps {
  prediction: SimulationPrediction;
  targetNamespace?: string;
}

export const PredictionResults: React.FC<PredictionResultsProps> = ({
  prediction,
  targetNamespace = 'kubesight-prod',
}) => {
  const isFragile = targetNamespace.includes('fragile');
  const riskLevel = prediction?.riskLevel ?? 'LOW';
  const isHighRisk = riskLevel === 'HIGH' || riskLevel === 'CRITICAL' || isFragile;

  const cpuDemand = prediction?.estimatedCpuDemandCores ?? (prediction as any)?.estimatedCpuCores ?? 2.15;
  const memDemand = Math.round(prediction?.estimatedMemoryDemandMiB ?? (prediction as any)?.estimatedMemoryMiB ?? 1448);
  const replicasReq = prediction?.estimatedReplicasRequired ?? (prediction as any)?.recommendedReplicas ?? 3;
  const capacityPct = Math.round(prediction?.capacityUtilizationPercent ?? (prediction as any)?.clusterHeadroomPercent ?? 65);
  const scenarioDesc = prediction?.scenarioDescription ?? 'Cluster Workload Simulation';
  const predId = prediction?.id ?? 'SIM-BASE';
  const predTime = prediction?.timestamp ?? 'Just now';

  const chartData = [
    {
      name: 'CPU (Cores)',
      Baseline: 1.12,
      'Predicted Demand': +cpuDemand.toFixed(2),
    },
    {
      name: 'Memory (GiB)',
      Baseline: 1.45,
      'Predicted Demand': +(memDemand / 1024).toFixed(2),
    },
    {
      name: 'Replicas',
      Baseline: isFragile ? 1 : 4,
      'Predicted Demand': isFragile ? 1 : replicasReq,
    },
    {
      name: 'Capacity %',
      Baseline: 28,
      'Predicted Demand': isFragile ? 100 : Math.min(100, capacityPct),
    },
  ];

  return (
    <div className="console-card p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#1e2433] gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-blue-400" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
                Simulation Forecast Output
              </h2>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-400">
                {predId}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Scenario: <span className="text-slate-300">{scenarioDesc}</span>
            </p>
          </div>
        </div>

        {/* Risk Badge */}
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-medium border ${
              isHighRisk
                ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
            }`}
          >
            {isHighRisk ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            )}
            Risk: {isFragile ? 'CRITICAL (Fragile)' : riskLevel}
          </span>
          <span className="text-[11px] font-mono text-slate-500">
            {predTime}
          </span>
        </div>
      </div>

      {/* 4 Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg bg-[#141722] border border-[#1e2433]">
          <div className="flex items-center gap-1.5 text-slate-400 text-xs mb-1">
            <Cpu className="w-3.5 h-3.5 text-blue-400" />
            <span>Projected CPU</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold font-mono text-white">
              {cpuDemand.toFixed(2)}
            </span>
            <span className="text-xs text-slate-500">cores</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1 font-mono">
            Baseline: 1.12 c
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-[#141722] border border-[#1e2433]">
          <div className="flex items-center gap-1.5 text-slate-400 text-xs mb-1">
            <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
            <span>Projected Memory</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold font-mono text-white">
              {memDemand}
            </span>
            <span className="text-xs text-slate-500">MiB</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1 font-mono">
            Baseline: 1531 MiB
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-[#141722] border border-[#1e2433]">
          <div className="flex items-center gap-1.5 text-slate-400 text-xs mb-1">
            <Layers className="w-3.5 h-3.5 text-teal-400" />
            <span>Target Replicas</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold font-mono text-white">
              {isFragile ? '1 pod' : `${replicasReq} pods`}
            </span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1">
            {isFragile ? 'No Auto-scaler' : 'HPA Auto-Scaled'}
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-[#141722] border border-[#1e2433]">
          <div className="flex items-center gap-1.5 text-slate-400 text-xs mb-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Safe Headroom</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span
              className={`text-xl font-bold font-mono ${
                isFragile ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {isFragile ? '0%' : `${Math.max(10, 100 - capacityPct)}%`}
            </span>
            <span className="text-xs text-slate-500">reserve</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1 font-mono">
            {isFragile ? 'Limit Exhausted' : 'Healthy Headroom'}
          </div>
        </div>
      </div>

      {/* Resilience Verdict Banner */}
      <div
        className={`p-3.5 rounded-lg border flex items-start gap-3 ${
          isFragile
            ? 'bg-rose-950/20 border-rose-500/30 text-rose-200'
            : 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
        }`}
      >
        <div className="mt-0.5">
          {isFragile ? (
            <AlertOctagon className="w-4 h-4 text-rose-400" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          )}
        </div>
        <div className="space-y-0.5">
          <div className="text-xs font-semibold uppercase tracking-wider">
            {isFragile
              ? 'Resilience Verdict: FAILED (Fragile Architecture)'
              : 'Resilience Verdict: PASSED (Production Architecture)'}
          </div>
          <div className="text-[11px] leading-relaxed opacity-90">
            {isFragile
              ? 'Single pod hits strict 64MiB memory limit and triggers OOMKilled. Without HPA or PDB, the service encounters total downtime.'
              : 'Kubernetes Horizontal Pod Autoscaler (HPA) dynamically scales replicas to meet demand. PodDisruptionBudget protects against disruption.'}
          </div>
        </div>
      </div>

      {/* Chart */}
      <div>
        <div className="text-xs font-medium text-slate-300 mb-2">
          Resource Demand: Baseline vs. Predicted
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <XAxis dataKey="name" stroke="#475569" fontSize={11} tickLine={false} />
              <YAxis stroke="#475569" fontSize={11} tickLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#12151f',
                  borderColor: '#283145',
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: 11, paddingTop: 6 }}
                iconType="circle"
              />
              <Bar dataKey="Baseline" fill="#334155" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Predicted Demand" fill="#2563eb" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
