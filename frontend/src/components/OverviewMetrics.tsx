import React from 'react';
import {
  Layers,
  Cpu,
  HardDrive,
  Activity,
  CheckCircle2,
} from 'lucide-react';
import type { ClusterMetrics } from '../types';

interface OverviewMetricsProps {
  metrics: ClusterMetrics;
}

export const OverviewMetrics: React.FC<OverviewMetricsProps> = ({ metrics }) => {
  const isHealthy = metrics.podHealth === 'healthy';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* Card 1: Pod Availability */}
      <div className="console-card p-4">
        <div className="flex items-center justify-between text-slate-400 mb-2">
          <span className="text-xs font-medium">Active Pods</span>
          <Layers className="w-4 h-4 text-slate-500" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold tracking-tight text-white font-mono">
            {metrics.runningPods}
          </span>
          <span className="text-xs text-slate-400">
            / {metrics.totalPods} ready
          </span>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium ${
              isHealthy
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isHealthy ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            {isHealthy ? 'Healthy' : 'Degraded'}
          </span>
          <span className="text-[11px] text-slate-500 font-mono">0 dropped</span>
        </div>
      </div>

      {/* Card 2: CPU Utilization */}
      <div className="console-card p-4">
        <div className="flex items-center justify-between text-slate-400 mb-2">
          <span className="text-xs font-medium">CPU Allocation</span>
          <Cpu className="w-4 h-4 text-slate-500" />
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-bold tracking-tight text-white font-mono">
            {metrics.cpuUtilizationPercent}%
          </span>
          <span className="text-xs text-slate-400 font-mono">
            {metrics.cpuUsedCores} / {metrics.cpuTotalCores} c
          </span>
        </div>
        <div className="mt-3">
          <div className="w-full h-1.5 rounded bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded transition-all duration-300 bg-blue-500"
              style={{ width: `${Math.min(100, Math.max(10, metrics.cpuUtilizationPercent))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Card 3: Memory Headroom */}
      <div className="console-card p-4">
        <div className="flex items-center justify-between text-slate-400 mb-2">
          <span className="text-xs font-medium">Memory Usage</span>
          <HardDrive className="w-4 h-4 text-slate-500" />
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-bold tracking-tight text-white font-mono">
            {metrics.memoryUtilizationPercent}%
          </span>
          <span className="text-xs text-slate-400 font-mono">
            {metrics.memoryUsedGiB} / {metrics.memoryTotalGiB} GiB
          </span>
        </div>
        <div className="mt-3">
          <div className="w-full h-1.5 rounded bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded transition-all duration-300 bg-indigo-500"
              style={{ width: `${Math.min(100, Math.max(10, metrics.memoryUtilizationPercent))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Card 4: Control Plane Health */}
      <div className="console-card p-4">
        <div className="flex items-center justify-between text-slate-400 mb-2">
          <span className="text-xs font-medium">Control Plane</span>
          <Activity className="w-4 h-4 text-emerald-400" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold tracking-tight text-emerald-400 font-mono">
            {metrics.isLiveCluster ? 'READY' : 'OFFLINE'}
          </span>
          <span className="text-xs text-slate-400">
            Minikube v1.35
          </span>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            Dry-Run & Sandbox Active
          </span>
          <span className="text-[11px] text-slate-500 font-mono">v1.35.1</span>
        </div>
      </div>
    </div>
  );
};
