import React from 'react';
import {
  Globe,
  Server,
  ArrowDown,
  Cpu,
  HardDrive,
  ShieldCheck,
  RefreshCw,
  Layers,
  Network,
} from 'lucide-react';
import type { TopologyNode } from '../types';

interface ClusterTopologyProps {
  nodes: TopologyNode[];
  onRefresh?: () => void;
  isLiveCluster: boolean;
  selectedNamespace?: string;
}

export const ClusterTopology: React.FC<ClusterTopologyProps> = ({
  nodes,
  onRefresh,
  isLiveCluster,
  selectedNamespace = 'kubesight-prod',
}) => {
  const ingressNode = nodes.find((n) => n.type === 'traffic') || {
    id: 'ingress-gw',
    name: 'Ingress Controller',
    role: 'Nginx Ingress / Gateway',
    type: 'traffic' as const,
    replicas: 1,
    status: 'healthy' as const,
    cpuUsage: '45m',
    memoryUsage: '92 MiB',
    rps: 120,
    latencyMs: 3.8,
    namespace: 'ingress-nginx',
  };

  const serviceNodes = nodes.filter((n) => n.type === 'service');
  const workerNodes = nodes.filter((n) => n.type === 'worker' || n.type === 'storage');

  return (
    <div className="buildly-card p-6 relative overflow-hidden flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-white/[0.06] mb-5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
            <Network className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-white tracking-tight">
                Cluster Topology &amp; Service Graph
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-400 border border-orange-500/20">
                {selectedNamespace}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Live dependency topology &amp; microservice health state
            </p>
          </div>
        </div>

        {onRefresh && (
          <button
            onClick={onRefresh}
            className="p-2 rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 hover:text-white transition-all border border-white/[0.06]"
            title="Refresh Topology"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Dependency Flow Graph */}
      <div className="flex flex-col items-center space-y-4 py-2">
        {/* Layer 1: Ingress */}
        <div className="w-full max-w-md p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-orange-500/20 text-orange-400 border border-orange-500/30 flex items-center justify-center">
              <Globe className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white flex items-center gap-2">
                {ingressNode.name}
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  {ingressNode.replicas} rep
                </span>
              </div>
              <div className="text-[10px] text-slate-400">{ingressNode.role}</div>
            </div>
          </div>
          <div className="text-right font-mono text-[11px]">
            <div className="text-slate-300 font-semibold">{ingressNode.rps} req/s</div>
            <div className="text-slate-400 text-[10px]">{ingressNode.latencyMs}ms p95</div>
          </div>
        </div>

        {/* Down Arrow */}
        <div className="flex items-center gap-1 text-slate-600">
          <ArrowDown className="w-4 h-4 text-orange-400/60 animate-bounce" />
        </div>

        {/* Layer 2: Microservices */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg">
          {serviceNodes.map((s) => (
            <div
              key={s.id}
              className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-2 hover:border-orange-500/30 transition-all"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-md bg-amber-500/20 text-amber-400 flex items-center justify-center">
                    <Server className="w-3 h-3" />
                  </div>
                  <span className="text-xs font-bold text-white">{s.name}</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.05] text-slate-300 border border-white/[0.08]">
                  {s.replicas} pods
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1 border-t border-white/[0.04]">
                <span className="flex items-center gap-1">
                  <Cpu className="w-3 h-3 text-orange-400" />
                  {s.cpuUsage}
                </span>
                <span className="flex items-center gap-1">
                  <HardDrive className="w-3 h-3 text-blue-400" />
                  {s.memoryUsage}
                </span>
                <span className="text-emerald-400 font-semibold">
                  {s.latencyMs}ms
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Down Arrow */}
        <div className="flex items-center gap-1 text-slate-600">
          <ArrowDown className="w-4 h-4 text-orange-400/60" />
        </div>

        {/* Layer 3: Worker & Storage */}
        <div className="w-full max-w-md">
          {workerNodes.map((w) => (
            <div
              key={w.id}
              className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center">
                  <Layers className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">{w.name}</div>
                  <div className="text-[10px] text-slate-400">{w.role}</div>
                </div>
              </div>
              <div className="text-right font-mono text-[11px] text-slate-400">
                <span>{w.memoryUsage} cache</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-slate-400">
        <span>Network Routing: Kube-DNS Internal</span>
        <span className="text-orange-400 font-medium">Cluster HA Guardrails: Active</span>
      </div>
    </div>
  );
};
