import React from 'react';
import {
  ShieldCheck,
  Cpu,
  HardDrive,
  Activity,
  Layers,
  Sparkles,
  ArrowUpRight,
  CheckCircle2,
} from 'lucide-react';
import type { ClusterMetrics } from '../types';

interface OverviewMetricsProps {
  metrics: ClusterMetrics;
}

export const OverviewMetrics: React.FC<OverviewMetricsProps> = ({ metrics }) => {
  const isHealthy = metrics.podHealth === 'healthy';

  return (
    <div className="space-y-4">
      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Pod Availability */}
        <div className="buildly-card p-5 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-full blur-2xl group-hover:bg-orange-500/10 transition-colors pointer-events-none" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium tracking-wide">Active Workloads</span>
            <div className="w-7 h-7 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
              <Layers className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight text-white font-mono">
              {metrics.runningPods}
            </span>
            <span className="text-xs text-slate-400 font-medium">
              / {metrics.totalPods} pods ready
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {isHealthy ? 'High Availability' : 'Degraded'}
            </span>
            <span className="text-[11px] text-slate-400 font-medium">0% drop</span>
          </div>
        </div>

        {/* Card 2: CPU Utilization */}
        <div className="buildly-card p-5 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full blur-2xl group-hover:bg-amber-500/10 transition-colors pointer-events-none" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium tracking-wide">CPU Allocation</span>
            <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Cpu className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-bold tracking-tight text-white font-mono">
              {metrics.cpuUtilizationPercent}%
            </span>
            <span className="text-xs text-slate-400 font-mono">
              {metrics.cpuUsedCores} / {metrics.cpuTotalCores} c
            </span>
          </div>
          <div className="mt-3">
            <div className="w-full h-1.5 rounded-full bg-slate-800/80 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500 bg-gradient-to-r from-orange-500 to-amber-400"
                style={{ width: `${Math.min(100, Math.max(15, metrics.cpuUtilizationPercent))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Card 3: Memory Headroom */}
        <div className="buildly-card p-5 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/5 rounded-full blur-2xl group-hover:bg-blue-500/10 transition-colors pointer-events-none" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium tracking-wide">RAM Headroom</span>
            <div className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <HardDrive className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-bold tracking-tight text-white font-mono">
              {100 - metrics.memoryUtilizationPercent}%
            </span>
            <span className="text-xs text-slate-400 font-mono">
              {metrics.memoryUsedGiB} / {metrics.memoryTotalGiB} GiB
            </span>
          </div>
          <div className="mt-3">
            <div className="w-full h-1.5 rounded-full bg-slate-800/80 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500 bg-gradient-to-r from-emerald-500 to-teal-400"
                style={{ width: `${Math.min(100, Math.max(20, 100 - metrics.memoryUtilizationPercent))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Card 4: Twin Model Accuracy */}
        <div className="buildly-card p-5 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full blur-2xl group-hover:bg-purple-500/10 transition-colors pointer-events-none" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium tracking-wide">Twin Prediction Accuracy</span>
            <div className="w-7 h-7 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight text-white font-mono">
              96.2%
            </span>
            <span className="text-xs text-emerald-400 font-medium">
              High Fidelity
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-purple-500/10 text-purple-300 border border-purple-500/20">
              <CheckCircle2 className="w-3 h-3 text-purple-400" />
              MAPE: 3.8%
            </span>
            <span className="text-[11px] text-slate-400 font-mono">k8s-twin-v2</span>
          </div>
        </div>
      </div>
    </div>
  );
};
