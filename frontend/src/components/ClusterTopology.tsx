import React from 'react';
import { Globe, Server, ArrowDown, Cpu, HardDrive, ShieldCheck, RefreshCw } from 'lucide-react';
import type { TopologyNode } from '../types';

interface ClusterTopologyProps {
  nodes: TopologyNode[];
  onRefresh?: () => void;
  isLiveCluster: boolean;
}

export const ClusterTopology: React.FC<ClusterTopologyProps> = ({
  nodes,
  onRefresh,
  isLiveCluster,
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
    namespace: 'ingress-nginx',
  };

  const serviceNodes = nodes.filter(n => n.type === 'service');
  const workerNodes = nodes.filter(n => n.type === 'worker' || n.type === 'storage');

  return (
    <div className="rounded relative" style={{ background: '#141414', border: '1px solid #1f1f1f' }}>
      {/* Header */}
      <div
        className="flex items-center justify-between px-5 py-3.5"
        style={{ borderBottom: '1px solid #1f1f1f' }}
      >
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold" style={{ color: '#f0f0f0' }}>
              Cluster Topology &amp; Service Dependency Graph
            </h2>
            <span
              className="text-[10px] font-mono px-2 py-0.5 rounded"
              style={{ background: '#1a1a1a', border: '1px solid #262626', color: '#5a5a5a' }}
            >
              ns: kubesight-lab
            </span>
          </div>
          <p className="text-[11px] mt-0.5" style={{ color: '#5a5a5a' }}>
            {isLiveCluster ? 'Synchronized with K8s API' : 'Lab Architecture Blueprint'}
          </p>
        </div>
        {onRefresh && (
          <button
            onClick={onRefresh}
            className="p-1.5 rounded transition-colors"
            style={{ color: '#5a5a5a' }}
            title="Refresh Topology"
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = '#f0f0f0'; (e.currentTarget as HTMLButtonElement).style.background = '#1a1a1a'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = '#5a5a5a'; (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="p-5 flex flex-col items-center space-y-4">
        {/* Tier 1: Ingress */}
        <div
          className="w-full max-w-md p-3 rounded"
          style={{
            background: '#1a1a1a',
            border: '1px solid #2a2a2a',
            borderLeft: '2px solid #4f86c6',
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Globe className="w-4 h-4" style={{ color: '#4f86c6' }} />
              <div>
                <span className="text-xs font-semibold block" style={{ color: '#f0f0f0' }}>
                  {ingressNode.name}
                </span>
                <span className="text-[10px] font-mono" style={{ color: '#5a5a5a' }}>
                  Incoming External Traffic
                </span>
              </div>
            </div>
            <div className="text-right">
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px]"
                style={{ background: '#152d1e', border: '1px solid #205c3a', color: '#6abf8a' }}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#3d9970' }} />
                Active
              </span>
              <div className="text-[10px] font-mono mt-1" style={{ color: '#5a5a5a' }}>
                {ingressNode.rps} req/s · {ingressNode.latencyMs}ms avg
              </div>
            </div>
          </div>
        </div>

        {/* Connector */}
        <div className="flex flex-col items-center">
          <div className="w-px h-6" style={{ background: '#333' }} />
          <ArrowDown className="w-3.5 h-3.5 -mt-1" style={{ color: '#5a5a5a' }} />
        </div>

        {/* Tier 2: Services */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
          {serviceNodes.map((service) => (
            <div
              key={service.id}
              className="p-3.5 rounded"
              style={{ background: '#1a1a1a', border: '1px solid #222' }}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Server className="w-3.5 h-3.5" style={{ color: '#5a5a5a' }} />
                  <div>
                    <h3 className="text-xs font-semibold" style={{ color: '#f0f0f0' }}>
                      {service.name}
                    </h3>
                    <span className="text-[10px] font-mono" style={{ color: '#5a5a5a' }}>
                      {service.role}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded"
                    style={{ background: '#1f1f1f', border: '1px solid #2a2a2a', color: '#8c8c8c' }}
                  >
                    {service.replicas}×
                  </span>
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px]"
                    style={{ background: '#152d1e', border: '1px solid #205c3a', color: '#6abf8a' }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#3d9970' }} />
                    Healthy
                  </span>
                </div>
              </div>

              {/* Resource sub-cells */}
              <div
                className="grid grid-cols-2 gap-2 mt-3 pt-2.5 text-[11px] font-mono"
                style={{ borderTop: '1px solid #1f1f1f' }}
              >
                <div
                  className="flex items-center justify-between px-2 py-1 rounded"
                  style={{ background: '#111' }}
                >
                  <span className="flex items-center gap-1 text-[10px]" style={{ color: '#5a5a5a' }}>
                    <Cpu className="w-3 h-3" /> CPU
                  </span>
                  <span style={{ color: '#8c8c8c' }}>{service.cpuUsage}</span>
                </div>
                <div
                  className="flex items-center justify-between px-2 py-1 rounded"
                  style={{ background: '#111' }}
                >
                  <span className="flex items-center gap-1 text-[10px]" style={{ color: '#5a5a5a' }}>
                    <HardDrive className="w-3 h-3" /> Memory
                  </span>
                  <span style={{ color: '#8c8c8c' }}>{service.memoryUsage}</span>
                </div>
              </div>

              <div className="flex items-center justify-between mt-2 text-[10px] font-mono" style={{ color: '#4d4d4d' }}>
                <span>RPS: {service.rps}</span>
                <span>Latency: {service.latencyMs}ms (p95)</span>
              </div>
            </div>
          ))}
        </div>

        {/* Connector */}
        <div className="flex flex-col items-center">
          <div className="w-px h-6" style={{ background: '#333' }} />
          <ArrowDown className="w-3.5 h-3.5 -mt-1" style={{ color: '#5a5a5a' }} />
        </div>

        {/* Tier 3: Workers */}
        <div className="w-full max-w-md space-y-2">
          {workerNodes.map((worker) => (
            <div
              key={worker.id}
              className="p-3 rounded flex items-center justify-between"
              style={{ background: '#1a1a1a', border: '1px solid #222' }}
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-3.5 h-3.5" style={{ color: '#5a5a5a' }} />
                <div>
                  <span className="text-xs font-semibold block" style={{ color: '#f0f0f0' }}>
                    {worker.name}
                  </span>
                  <span className="text-[10px] font-mono" style={{ color: '#5a5a5a' }}>
                    {worker.role}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono">
                <span style={{ color: '#5a5a5a' }}>{worker.cpuUsage} CPU</span>
                <span style={{ color: '#5a5a5a' }}>{worker.memoryUsage}</span>
                <span
                  className="px-1.5 py-0.5 rounded text-[10px]"
                  style={{ background: '#152d1e', border: '1px solid #205c3a', color: '#6abf8a' }}
                >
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
