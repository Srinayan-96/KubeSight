import React from 'react';
import {
  Server,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Box,
  Cpu,
  Layers,
} from 'lucide-react';
import type { LivePodRecord } from '../types';

interface LivePodViewerProps {
  pods: LivePodRecord[];
  selectedNamespace: string;
  onRefresh?: () => void;
}

export const LivePodViewer: React.FC<LivePodViewerProps> = ({
  pods,
  selectedNamespace,
  onRefresh,
}) => {
  const isFragile = selectedNamespace.includes('fragile');

  return (
    <div className="console-card p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#1e2433] gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600/15 text-blue-400 flex items-center justify-center font-bold">
            <Box className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
                Live Kubernetes Pods Inspector
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                {selectedNamespace}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Control Plane
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Direct telemetry queried from Minikube API server ({pods.length} active pods in namespace)
            </p>
          </div>
        </div>

        {onRefresh && (
          <button
            onClick={onRefresh}
            className="btn-console-secondary text-xs flex items-center gap-1.5 py-1 px-2.5"
            title="Refresh Pod Status"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync kubectl</span>
          </button>
        )}
      </div>

      {/* Live Pods Table / Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {pods.map((pod) => {
          const isReady = pod.ready;
          const isCrashing = pod.restarts > 5 || pod.phase === 'CrashLoopBackOff' || !isReady;

          return (
            <div
              key={pod.name}
              className={`p-3.5 rounded-lg border transition-colors ${
                isCrashing
                  ? 'bg-[#1a1215] border-rose-500/30'
                  : 'bg-[#141722] border-[#1e2433]'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-2.5 h-2.5 rounded-full ${
                      isReady ? 'bg-emerald-400' : 'bg-rose-400 animate-ping'
                    }`}
                  />
                  <span className="text-xs font-mono font-medium text-white truncate max-w-[180px]" title={pod.name}>
                    {pod.name}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                    isReady
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                  }`}
                >
                  {isReady ? '1/1 Ready' : '0/1 Degraded'}
                </span>
              </div>

              <div className="space-y-1 text-[11px] font-mono text-slate-400 pt-1 border-t border-[#1a1f2c]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Phase:</span>
                  <span className={isReady ? 'text-slate-200' : 'text-rose-400 font-bold'}>
                    {pod.phase}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Restart Count:</span>
                  <span className={pod.restarts > 0 ? 'text-amber-400 font-bold' : 'text-slate-300'}>
                    {pod.restarts} restarts
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Pod IP:</span>
                  <span className="text-slate-300">{pod.ip}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Node:</span>
                  <span className="text-slate-300">{pod.node}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Grounded Terminal Proof Helper */}
      <div className="p-3 rounded bg-[#0d1017] border border-[#1a202c] flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-400 gap-2">
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="text-blue-400">$</span>
          <span>kubectl get pods -n {selectedNamespace} -o wide</span>
        </div>
        <span className="text-[11px] text-slate-500">
          {isFragile
            ? '⚠️ Notice: 1 single replica starved at 64MiB -> Constant OOMKilled restarts'
            : '🛡️ Notice: 3 HA replicas healthy across minikube with zero downtime'}
        </span>
      </div>
    </div>
  );
};
