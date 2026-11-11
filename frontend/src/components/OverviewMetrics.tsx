import React from 'react';
import { Box, Cpu, HardDrive, PlayCircle, Info } from 'lucide-react';
import type { ClusterMetrics } from '../types';

interface OverviewMetricsProps {
  metrics: ClusterMetrics;
}

function getBarColor(pct: number): string {
  if (pct > 80) return '#c0404a';
  if (pct > 60) return '#c0864a';
  return '#3d9970';
}

export const OverviewMetrics: React.FC<OverviewMetricsProps> = ({ metrics }) => {
  return (
    <div className="space-y-3">
      {/* Demo data notice */}
      {!metrics.isLiveCluster && (
        <div
          className="flex items-center justify-between px-3.5 py-2 rounded text-xs"
          style={{
            background: '#1f1708',
            border: '1px solid #3a2a10',
            color: '#c0864a',
          }}
        >
          <div className="flex items-center gap-2">
            <Info className="w-3.5 h-3.5 flex-shrink-0" />
            <span>
              <strong>Observability Notice:</strong> Live cluster offline — displaying illustrative baseline telemetry.
            </span>
          </div>
          <span
            className="font-mono text-[10px] px-2 py-0.5 rounded flex-shrink-0"
            style={{ background: '#2a1a08', border: '1px solid #3a2a10', color: '#c0864a' }}
          >
            DEMO DATA
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Running Pods */}
        <div
          className="p-4 rounded"
          style={{ background: '#141414', border: '1px solid #1f1f1f' }}
        >
          <div className="text-[11px] uppercase tracking-widest mb-3" style={{ color: '#4d4d4d' }}>
            Running Pods
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono" style={{ color: '#f0f0f0' }}>
              {metrics.runningPods}
            </span>
            <span className="text-xs" style={{ color: '#5a5a5a' }}>/ {metrics.totalPods} total</span>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px]"
              style={{
                background: metrics.podHealth === 'healthy' ? '#152d1e' : '#2d1515',
                border: `1px solid ${metrics.podHealth === 'healthy' ? '#205c3a' : '#5c2020'}`,
                color: metrics.podHealth === 'healthy' ? '#6abf8a' : '#e57373',
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: metrics.podHealth === 'healthy' ? '#3d9970' : '#c0404a' }}
              />
              {metrics.podHealth === 'healthy' ? 'All Pods Ready' : 'Degraded'}
            </span>
            <span className="text-[11px] font-mono" style={{ color: '#4d4d4d' }}>ns: lab</span>
          </div>
        </div>

        {/* CPU Utilization */}
        <div
          className="p-4 rounded"
          style={{ background: '#141414', border: '1px solid #1f1f1f' }}
        >
          <div className="text-[11px] uppercase tracking-widest mb-3" style={{ color: '#4d4d4d' }}>
            CPU Utilization
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono" style={{ color: '#f0f0f0' }}>
              {metrics.cpuUtilizationPercent}%
            </span>
            <span className="text-xs font-mono" style={{ color: '#5a5a5a' }}>
              {metrics.cpuUsedCores} / {metrics.cpuTotalCores} cores
            </span>
          </div>
          <div className="mt-3">
            <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: '#1f1f1f' }}>
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(100, metrics.cpuUtilizationPercent)}%`,
                  background: getBarColor(metrics.cpuUtilizationPercent),
                }}
              />
            </div>
            <div className="flex justify-between items-center mt-1.5 text-[10px] font-mono" style={{ color: '#4d4d4d' }}>
              <span>Threshold: 80%</span>
              <span>Headroom: {(metrics.cpuTotalCores - metrics.cpuUsedCores).toFixed(2)} cores</span>
            </div>
          </div>
        </div>

        {/* Memory Utilization */}
        <div
          className="p-4 rounded"
          style={{ background: '#141414', border: '1px solid #1f1f1f' }}
        >
          <div className="text-[11px] uppercase tracking-widest mb-3" style={{ color: '#4d4d4d' }}>
            Memory Utilization
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono" style={{ color: '#f0f0f0' }}>
              {metrics.memoryUtilizationPercent}%
            </span>
            <span className="text-xs font-mono" style={{ color: '#5a5a5a' }}>
              {metrics.memoryUsedGiB} / {metrics.memoryTotalGiB} GiB
            </span>
          </div>
          <div className="mt-3">
            <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: '#1f1f1f' }}>
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(100, metrics.memoryUtilizationPercent)}%`,
                  background: getBarColor(metrics.memoryUtilizationPercent),
                }}
              />
            </div>
            <div className="flex justify-between items-center mt-1.5 text-[10px] font-mono" style={{ color: '#4d4d4d' }}>
              <span>OOM Limit: 90%</span>
              <span>Available: {(metrics.memoryTotalGiB - metrics.memoryUsedGiB).toFixed(2)} GiB</span>
            </div>
          </div>
        </div>

        {/* Active Simulations */}
        <div
          className="p-4 rounded"
          style={{ background: '#141414', border: '1px solid #1f1f1f' }}
        >
          <div className="text-[11px] uppercase tracking-widest mb-3" style={{ color: '#4d4d4d' }}>
            Active Simulations
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono" style={{ color: '#f0f0f0' }}>
              {metrics.activeSimulationsCount}
            </span>
            <span className="text-xs" style={{ color: '#5a5a5a' }}>in-memory</span>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-[11px]" style={{ color: '#7c5cad' }}>Digital Twin Engine</span>
            <span
              className="font-mono text-[10px] px-2 py-0.5 rounded"
              style={{ background: '#1a1a1a', border: '1px solid #262626', color: '#5a5a5a' }}
            >
              Deterministic
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
