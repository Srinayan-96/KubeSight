import React from 'react';
import { Box, Cpu, HardDrive, PlayCircle, Info } from 'lucide-react';
import type { ClusterMetrics } from '../types';

interface OverviewMetricsProps {
  metrics: ClusterMetrics;
}

export const OverviewMetrics: React.FC<OverviewMetricsProps> = ({ metrics }) => {
  return (
    <div className="space-y-3">
      {/* Informative banner if using demo data */}
      {!metrics.isLiveCluster && (
        <div className="flex items-center justify-between px-3.5 py-2 rounded-lg bg-amber-950/20 border border-amber-600/30 text-amber-300 text-xs">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <span>
              <strong>Observability Notice:</strong> Live Kubernetes cluster is currently offline. Displaying illustrative baseline telemetry. Real-time metrics will activate in Phase 4/5 upon cluster rollout.
            </span>
          </div>
          <span className="font-mono text-[11px] bg-amber-900/40 px-2 py-0.5 rounded border border-amber-600/30">
            DEMO DATA
          </span>
        </div>
      )}

      {/* 4 Cards in 2-column desktop grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Running Pods */}
        <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-4 relative overflow-hidden transition-all duration-200 hover:border-[#2D3F5D]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">Running Pods</span>
            <div className="w-7 h-7 rounded-md bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Box className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-white">
              {metrics.runningPods}
            </span>
            <span className="text-xs text-slate-400">/ {metrics.totalPods} total</span>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-950/40 border border-emerald-500/30 text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {metrics.podHealth === 'healthy' ? 'All Pods Ready' : 'Degraded'}
            </span>
            <span className="text-[11px] text-slate-400 font-mono">namespace: lab</span>
          </div>
        </div>

        {/* Card 2: CPU Utilization */}
        <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-4 relative overflow-hidden transition-all duration-200 hover:border-[#2D3F5D]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">CPU Utilization</span>
            <div className="w-7 h-7 rounded-md bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <Cpu className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-white">
              {metrics.cpuUtilizationPercent}%
            </span>
            <span className="text-xs font-mono text-slate-400">
              {metrics.cpuUsedCores} / {metrics.cpuTotalCores} cores
            </span>
          </div>
          <div className="mt-3">
            <div className="w-full bg-[#1F2E45] rounded-full h-1.5 overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-500 ${
                  metrics.cpuUtilizationPercent > 80 
                    ? 'bg-rose-500' 
                    : metrics.cpuUtilizationPercent > 60 
                    ? 'bg-amber-400' 
                    : 'bg-blue-500'
                }`}
                style={{ width: `${Math.min(100, metrics.cpuUtilizationPercent)}%` }}
              />
            </div>
            <div className="flex justify-between items-center mt-1.5 text-[10px] text-slate-400 font-mono">
              <span>Threshold: 80%</span>
              <span>Headroom: {(metrics.cpuTotalCores - metrics.cpuUsedCores).toFixed(2)} cores</span>
            </div>
          </div>
        </div>

        {/* Card 3: Memory Utilization */}
        <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-4 relative overflow-hidden transition-all duration-200 hover:border-[#2D3F5D]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">Memory Utilization</span>
            <div className="w-7 h-7 rounded-md bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <HardDrive className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-white">
              {metrics.memoryUtilizationPercent}%
            </span>
            <span className="text-xs font-mono text-slate-400">
              {metrics.memoryUsedGiB} / {metrics.memoryTotalGiB} GiB
            </span>
          </div>
          <div className="mt-3">
            <div className="w-full bg-[#1F2E45] rounded-full h-1.5 overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-500 ${
                  metrics.memoryUtilizationPercent > 80 
                    ? 'bg-rose-500' 
                    : metrics.memoryUtilizationPercent > 60 
                    ? 'bg-amber-400' 
                    : 'bg-purple-500'
                }`}
                style={{ width: `${Math.min(100, metrics.memoryUtilizationPercent)}%` }}
              />
            </div>
            <div className="flex justify-between items-center mt-1.5 text-[10px] text-slate-400 font-mono">
              <span>OOM Limit: 90%</span>
              <span>Available: {(metrics.memoryTotalGiB - metrics.memoryUsedGiB).toFixed(2)} GiB</span>
            </div>
          </div>
        </div>

        {/* Card 4: Active Simulations */}
        <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-4 relative overflow-hidden transition-all duration-200 hover:border-[#2D3F5D]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">Active Simulations</span>
            <div className="w-7 h-7 rounded-md bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <PlayCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-white">
              {metrics.activeSimulationsCount}
            </span>
            <span className="text-xs text-slate-400">in-memory</span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
            <span className="text-cyan-400/90 font-medium">Digital Twin Engine</span>
            <span className="font-mono text-[10px] bg-[#162238] px-2 py-0.5 rounded border border-[#1F2E45]">
              Deterministic
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
