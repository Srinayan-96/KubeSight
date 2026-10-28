import React from 'react';
import { Globe, Server, ArrowDown, Activity, Cpu, HardDrive, ShieldCheck, RefreshCw } from 'lucide-react';
import type { TopologyNode } from '../types';

interface ClusterTopologyProps {
  nodes: TopologyNode[];
  onRefresh?: () => void;
  isLiveCluster: boolean;
}

export const ClusterTopology: React.FC<ClusterTopologyProps> = ({ 
  nodes, 
  onRefresh,
  isLiveCluster 
}) => {
  const ingressNode = nodes.find(n => n.type === 'traffic') || {
    id: 'ingress-gw',
    name: 'Ingress Controller',
    role: 'Nginx Ingress / Traffic Gateway',
    type: 'traffic' as const,
    replicas: 1,
    status: 'healthy' as const,
    cpuUsage: '45m',
    memoryUsage: '92 MiB',
    rps: 120,
    latencyMs: 4,
    namespace: 'ingress-nginx'
  };

  const serviceNodes = nodes.filter(n => n.type === 'service');
  const workerNodes = nodes.filter(n => n.type === 'worker' || n.type === 'storage');

  return (
    <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-5 relative">
      <div className="flex items-center justify-between mb-6 pb-3 border-b border-[#1F2E45]">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-400" />
              Cluster Topology & Service Dependency Graph
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#162238] border border-[#1F2E45] text-slate-300">
              namespace: kubesight-lab
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time topology and pod health hierarchy {isLiveCluster ? '(Synchronized with K8s API)' : '(Lab Architecture Blueprint)'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onRefresh && (
            <button 
              onClick={onRefresh}
              className="p-1.5 rounded-md hover:bg-[#162238] text-slate-400 hover:text-white transition-colors"
              title="Refresh Topology"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col items-center space-y-4 py-2">
        {/* Tier 1: Ingress / Incoming Traffic Gateway */}
        <div className="w-full max-w-md bg-[#162238]/90 border border-blue-500/30 rounded-lg p-3 shadow-md relative group hover:border-blue-400 transition-all">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-semibold text-white block">{ingressNode.name}</span>
                <span className="text-[10px] text-slate-400 font-mono">Incoming External Traffic</span>
              </div>
            </div>
            <div className="text-right">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-950/40 border border-emerald-500/30 text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Active
              </span>
              <div className="text-[10px] font-mono text-slate-400 mt-1">
                {ingressNode.rps} req/s • {ingressNode.latencyMs}ms avg
              </div>
            </div>
          </div>
        </div>

        {/* Directional Connector */}
        <div className="flex flex-col items-center">
          <div className="w-0.5 h-6 bg-gradient-to-b from-blue-500/60 to-slate-700" />
          <ArrowDown className="w-3.5 h-3.5 text-blue-400 -mt-1" />
        </div>

        {/* Tier 2: Microservices Layer (Product API & Order API) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
          {serviceNodes.map((service) => (
            <div 
              key={service.id}
              className="bg-[#0E1726] border border-[#1F2E45] rounded-lg p-3.5 relative hover:border-[#2D3F5D] transition-all group"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                    <Server className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-white group-hover:text-blue-300 transition-colors">
                      {service.name}
                    </h3>
                    <span className="text-[10px] font-mono text-slate-400">{service.role}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono bg-blue-950/40 text-blue-300 border border-blue-500/30 px-1.5 py-0.5 rounded">
                    {service.replicas} {service.replicas === 1 ? 'replica' : 'replicas'}
                  </span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-950/40 border border-emerald-500/30 text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    Healthy
                  </span>
                </div>
              </div>

              {/* Resource Consumption Indicators */}
              <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-[#1F2E45]/60 text-[11px] font-mono">
                <div className="flex items-center justify-between bg-[#111A2E] px-2 py-1 rounded">
                  <span className="text-slate-400 flex items-center gap-1 text-[10px]">
                    <Cpu className="w-3 h-3 text-indigo-400" /> CPU
                  </span>
                  <span className="text-slate-200 font-medium">{service.cpuUsage}</span>
                </div>
                <div className="flex items-center justify-between bg-[#111A2E] px-2 py-1 rounded">
                  <span className="text-slate-400 flex items-center gap-1 text-[10px]">
                    <HardDrive className="w-3 h-3 text-purple-400" /> Memory
                  </span>
                  <span className="text-slate-200 font-medium">{service.memoryUsage}</span>
                </div>
              </div>

              <div className="flex items-center justify-between mt-2 text-[10px] text-slate-400 font-mono">
                <span>RPS: {service.rps}</span>
                <span>Latency: {service.latencyMs}ms (p95)</span>
              </div>
            </div>
          ))}
        </div>

        {/* Directional Connector */}
        <div className="flex flex-col items-center">
          <div className="w-0.5 h-6 bg-gradient-to-b from-slate-600 to-slate-700" />
          <ArrowDown className="w-3.5 h-3.5 text-slate-400 -mt-1" />
        </div>

        {/* Tier 3: Supporting Service / Worker Tier */}
        <div className="w-full max-w-md">
          {workerNodes.map((worker) => (
            <div 
              key={worker.id}
              className="bg-[#0E1726] border border-[#1F2E45] rounded-lg p-3 flex items-center justify-between hover:border-[#2D3F5D] transition-all"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-white block">{worker.name}</span>
                  <span className="text-[10px] text-slate-400 font-mono">{worker.role}</span>
                </div>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono">
                <span className="text-slate-400">{worker.cpuUsage} CPU</span>
                <span className="text-slate-400">{worker.memoryUsage} Mem</span>
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-950/40 border border-emerald-500/30 text-emerald-400">
                  Ready
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
