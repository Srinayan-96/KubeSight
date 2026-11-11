import React, { useState } from 'react';
import { ShieldAlert, X, AlertTriangle, CheckCircle, Lock } from 'lucide-react';
import type { SimulationParams } from '../types';

interface ExperimentModalProps {
  isOpen: boolean;
  onClose: () => void;
  params: SimulationParams;
  isLiveCluster: boolean;
  onConfirmExecution: (durationSeconds: number) => void;
}

export const ExperimentModal: React.FC<ExperimentModalProps> = ({
  isOpen,
  onClose,
  params,
  isLiveCluster,
  onConfirmExecution,
}) => {
  const [confirmed, setConfirmed] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState(30);

  if (!isOpen) return null;

  const isUnsupported = params.failureScenario === 'node_failure' && !isLiveCluster;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.70)' }}
    >
      <div
        className="max-w-lg w-full p-6 rounded relative"
        style={{
          background: '#141414',
          border: '1px solid #2a2a2a',
          boxShadow: '0 25px 50px rgba(0,0,0,0.6)',
        }}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4"
          style={{ color: '#5a5a5a' }}
          onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = '#f0f0f0'; }}
          onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = '#5a5a5a'; }}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div
          className="flex items-center gap-3 mb-4 pb-3"
          style={{ borderBottom: '1px solid #1f1f1f' }}
        >
          <div
            className="w-9 h-9 rounded flex items-center justify-center"
            style={{ background: '#1f1708', border: '1px solid #3a2a10' }}
          >
            <ShieldAlert className="w-5 h-5" style={{ color: '#c0864a' }} />
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: '#f0f0f0' }}>
              Controlled Experiment Execution Guard
            </h3>
            <p className="text-[11px]" style={{ color: '#5a5a5a' }}>
              Target Namespace: <code className="font-mono" style={{ color: '#4f86c6' }}>kubesight-lab</code>
            </p>
          </div>
        </div>

        {/* Impact Summary */}
        <div className="space-y-3 mb-4 text-xs">
          <div className="p-3 rounded space-y-2" style={{ background: '#111', border: '1px solid #1f1f1f' }}>
            {[
              { label: 'Target Workload:', value: 'Product API & Order API', color: '#f0f0f0' },
              { label: 'Traffic Load Multiplier:', value: `${params.trafficMultiplier}× (Synthetic k6 Load)`, color: '#4f86c6' },
              { label: 'Chaos Injection:', value: params.failureScenario, color: '#c0864a' },
              { label: 'Memory Cgroup Bound:', value: `${params.memoryPerReplicaMiB} MiB / replica`, color: '#7c5cad' },
            ].map(({ label, value, color }) => (
              <div key={label} className="flex justify-between">
                <span style={{ color: '#5a5a5a' }}>{label}</span>
                <span className="font-semibold font-mono" style={{ color }}>{value}</span>
              </div>
            ))}
          </div>

          {/* Safety guards */}
          <div
            className="p-3 rounded space-y-1"
            style={{ background: '#0f1a2a', border: '1px solid #1a2d47' }}
          >
            <div className="flex items-center gap-2 font-medium text-xs" style={{ color: '#4f86c6' }}>
              <Lock className="w-3.5 h-3.5" />
              Safety Constraints Enforced:
            </div>
            <ul className="list-disc pl-5 text-[11px] space-y-0.5" style={{ color: '#5a5a5a' }}>
              <li>Blast radius limited to dedicated <code className="font-mono" style={{ color: '#8c8c8c' }}>kubesight-lab</code> namespace</li>
              <li>Resource quotas and hard timeouts strictly enforced</li>
              <li>No arbitrary host commands or cluster-wide deletion</li>
            </ul>
          </div>

          {/* Unsupported warning */}
          {isUnsupported ? (
            <div
              className="p-3 rounded text-xs flex items-start gap-2"
              style={{ background: '#2d1515', border: '1px solid #5c2020', color: '#e57373' }}
            >
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div>
                <strong>Execution Rejected:</strong> Node failure scenario cannot be physically applied because
                live cluster is offline or running on a single host. Only model-based simulation is permitted.
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-medium" style={{ color: '#8c8c8c' }}>
                Experiment Duration Limit (Seconds):
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min="10"
                  max="120"
                  step="10"
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(parseInt(e.target.value, 10))}
                  className="flex-1"
                />
                <span
                  className="font-mono text-xs px-2 py-0.5 rounded"
                  style={{ background: '#1f1708', border: '1px solid #3a2a10', color: '#c0864a' }}
                >
                  {durationSeconds}s
                </span>
              </div>
            </div>
          )}

          {/* Confirmation checkbox */}
          {!isUnsupported && (
            <label className="flex items-center gap-2 pt-2 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="w-4 h-4 rounded"
                style={{ accentColor: '#4f86c6' }}
              />
              <span className="text-xs" style={{ color: '#8c8c8c' }}>
                I understand this will apply real stress to the lab test microservices for {durationSeconds} seconds.
              </span>
            </label>
          )}
        </div>

        {/* Actions */}
        <div
          className="flex justify-end gap-3 pt-3"
          style={{ borderTop: '1px solid #1f1f1f' }}
        >
          <button
            onClick={onClose}
            className="px-4 py-2 rounded text-xs font-medium transition-colors"
            style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', color: '#8c8c8c' }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = '#222'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = '#1a1a1a'; }}
          >
            Cancel
          </button>
          {!isUnsupported && (
            <button
              disabled={!confirmed}
              onClick={() => {
                onConfirmExecution(durationSeconds);
                onClose();
              }}
              className="px-4 py-2 rounded text-xs font-semibold tracking-wide flex items-center gap-1.5 transition-colors disabled:opacity-40"
              style={{ background: '#4f86c6', color: '#fff' }}
              onMouseEnter={e => { if (confirmed) (e.currentTarget as HTMLButtonElement).style.background = '#5a90d0'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = '#4f86c6'; }}
            >
              <CheckCircle className="w-4 h-4" />
              Confirm &amp; Execute Experiment
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
