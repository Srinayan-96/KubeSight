import React, { useState } from 'react';
import { 
  ShieldAlert, 
  X, 
  AlertTriangle, 
  CheckCircle, 
  Lock
} from 'lucide-react';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="bg-[#111827] border border-[#2D3F5D] rounded-xl max-w-lg w-full p-6 shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-4 pb-3 border-b border-[#1F2E45]">
          <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Controlled Experiment Execution Guard
            </h3>
            <p className="text-xs text-slate-400">Target Namespace: <code className="text-blue-300 font-mono">kubesight-lab</code></p>
          </div>
        </div>

        {/* Impact Summary */}
        <div className="space-y-3 mb-4 text-xs">
          <div className="bg-[#0E1526] p-3 rounded-lg border border-[#1F2E45] space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-400">Target Workload:</span>
              <span className="font-semibold text-white font-mono">Product API & Order API</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Traffic Load Multiplier:</span>
              <span className="font-semibold text-blue-400 font-mono">{params.trafficMultiplier}× (Synthetic k6 Load)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Chaos Injection:</span>
              <span className="font-semibold text-amber-300 font-mono">{params.failureScenario}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Memory Cgroup Bound:</span>
              <span className="font-semibold text-purple-300 font-mono">{params.memoryPerReplicaMiB} MiB / replica</span>
            </div>
          </div>

          {/* Safety guard checks */}
          <div className="p-3 rounded-lg bg-blue-950/20 border border-blue-500/30 space-y-1 text-slate-300">
            <div className="flex items-center gap-2 font-medium text-blue-300">
              <Lock className="w-3.5 h-3.5" />
              Safety Constraints Enforced:
            </div>
            <ul className="list-disc pl-5 text-[11px] text-slate-400 space-y-0.5">
              <li>Blast radius limited to dedicated <code className="text-blue-200">kubesight-lab</code> namespace</li>
              <li>Resource quotas and hard timeouts strictly enforced</li>
              <li>No arbitrary host commands or cluster-wide deletion</li>
            </ul>
          </div>

          {/* Unsupported warning */}
          {isUnsupported ? (
            <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-rose-300 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
              <div>
                <strong>Execution Rejected:</strong> Node failure scenario cannot be physically applied because live cluster is offline or running on a single host. Only model-based simulation is permitted.
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-slate-300 font-medium">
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
                  className="flex-1 accent-amber-500"
                />
                <span className="font-mono text-xs text-amber-400 bg-amber-950/60 px-2 py-0.5 rounded border border-amber-500/30">
                  {durationSeconds}s
                </span>
              </div>
            </div>
          )}

          {/* Explicit Confirmation Checkbox */}
          {!isUnsupported && (
            <label className="flex items-center gap-2 pt-2 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="rounded accent-blue-600 w-4 h-4"
              />
              <span className="text-xs text-slate-200">
                I understand this will apply real stress to the lab test microservices for {durationSeconds} seconds.
              </span>
            </label>
          )}
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-3 border-t border-[#1F2E45]">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#162238] hover:bg-[#1F2E45] text-slate-300 text-xs font-medium"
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
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-xs font-semibold tracking-wide flex items-center gap-1.5 shadow-md shadow-amber-600/20"
            >
              <CheckCircle className="w-4 h-4" />
              Confirm & Execute Experiment
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
