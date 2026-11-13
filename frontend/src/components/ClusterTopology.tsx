import React from 'react';
import {
  Globe,
  Server,
  ArrowDown,
  Cpu,
  HardDrive,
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
    <div className="console-card p-5 flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[#1e2433] mb-4">
        <div className="flex items-center gap-2">
          <Network className="w-4 h-4 text-blue-400" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
                Service Topology Graph
              </h2>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-300">
                {selectedNamespace}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Live dependency topology and health metrics
            </p>
          </div>
        </div>

        {onRefresh && (
          <button
            onClick={onRefresh}
            className="p-1.5 rounded bg-[#181c27] hover:bg-[#222838] text-slate-400 hover:text-white transition-colors border border-[#23293a]"
            title="Refresh Topology"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Dependency Flow Graph */}
      <div className="flex flex-col items-center space-y-3 py-1">
        {/* Layer 1: Ingress */}
        <div className="w-full max-w-md p-3 rounded-lg bg-[#141722] border border-[#1e2433] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded bg-blue-600/15 text-blue-400 flex items-center justify-center">
              <Globe className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                {ingressNode.name}
                <span className="text-[10px] font-mono px-1.5 rounded bg-slate-800 text-slate-300">
                  {ingressNode.replicas} rep
                </span>
              </div>
              <div className="text-[10px] text-slate-400">{ingressNode.role}</div>
            </div>
          </div>
          <div className="text-right font-mono text-[11px]">
            <div className="text-slate-300">{ingressNode.rps} req/s</div>
            <div className="text-slate-500 text-[10px]">{ingressNode.latencyMs}ms p95</div>
          </div>
        </div>

        {/* Down Arrow */}
        <div className="text-slate-600">
          <ArrowDown className="w-3.5 h-3.5" />
        </div>

        {/* Layer 2: Microservices */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-lg">
          {serviceNodes.map((s) => (
            <div
              key={s.id}
              className="p-3 rounded-lg bg-[#141722] border border-[#1e2433] space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Server className="w-3.5 h-3.5 text-blue-400" />
                  <span className="text-xs font-medium text-white">{s.name}</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 rounded bg-slate-800 text-slate-300">
                  {s.replicas} pods
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1 border-t border-[#1a1f2c]">
                <span>{s.cpuUsage}</span>
                <span>{s.memoryUsage}</span>
                <span className="text-emerald-400 font-medium">
                  {s.latencyMs}ms
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Down Arrow */}
        <div className="text-slate-600">
          <ArrowDown className="w-3.5 h-3.5" />
        </div>

        {/* Layer 3: Worker & Storage */}
        <div className="w-full max-w-md">
          {workerNodes.map((w) => (
            <div
              key={w.id}
              className="p-2.5 rounded-lg bg-[#141722] border border-[#1e2433] flex items-center justify-between"
            >
              <div className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-xs text-white">{w.name}</span>
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                {w.memoryUsage} cache
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-2.5 border-t border-[#1e2433] flex items-center justify-between text-[11px] text-slate-500">
        <span>DNS: kube-dns</span>
        <span className="text-blue-400 font-mono">PDB: active</span>
      </div>
    </div>
  );
};
