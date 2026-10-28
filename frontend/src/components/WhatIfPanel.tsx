import React, { useState } from 'react';
import { 
  Sliders, 
  Play, 
  AlertTriangle, 
  ShieldAlert, 
  CheckCircle2, 
  Sparkles, 
  Info,
  ServerOff,
  Flame
} from 'lucide-react';
import type { SimulationParams, FailureScenarioType } from '../types';

interface WhatIfPanelProps {
  params: SimulationParams;
  onParamsChange: (newParams: SimulationParams) => void;
  onRunSimulation: () => void;
  isLoading: boolean;
  isLiveCluster: boolean;
  onExecuteExperimentModal: () => void;
}

export const WhatIfPanel: React.FC<WhatIfPanelProps> = ({
  params,
  onParamsChange,
  onRunSimulation,
  isLoading,
  isLiveCluster,
  onExecuteExperimentModal,
}) => {
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleTrafficChange = (val: number) => {
    if (val < 1 || val > 5) {
      setValidationError('Traffic multiplier must be between 1.0x and 5.0x');
      return;
    }
    setValidationError(null);
    onParamsChange({ ...params, trafficMultiplier: val });
  };

  const handleMemoryChange = (val: number) => {
    if (val < 256 || val > 1024) {
      setValidationError('Memory limit must be between 256 and 1024 MiB');
      return;
    }
    setValidationError(null);
    onParamsChange({ ...params, memoryPerReplicaMiB: val });
  };

  const handleScenarioChange = (scenario: FailureScenarioType) => {
    onParamsChange({ ...params, failureScenario: scenario });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (params.trafficMultiplier < 1 || params.trafficMultiplier > 5) {
      setValidationError('Please select a valid traffic multiplier.');
      return;
    }
    setValidationError(null);
    onRunSimulation();
  };

  return (
    <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-5 shadow-lg relative">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 mb-5 border-b border-[#1F2E45]">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-white">
              What-If Simulation Engine
            </h2>
            <p className="text-xs text-slate-400">
              Configure hypothetical stress parameters to forecast cluster behavior
            </p>
          </div>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-950/60 border border-blue-500/30 text-blue-300 flex items-center gap-1">
          <Sparkles className="w-3 h-3" /> {isLiveCluster ? 'Live Twin' : 'Deterministic Model'}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Control 1: Traffic Increase Slider */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-xs">
            <label className="font-medium text-slate-200 flex items-center gap-1.5">
              <span>Traffic Increase Multiplier</span>
              <span className="text-slate-400 font-normal">(Incoming load factor)</span>
            </label>
            <span className="font-mono text-xs font-bold text-blue-400 bg-blue-950/80 px-2.5 py-0.5 rounded border border-blue-500/40">
              {params.trafficMultiplier.toFixed(1)}× Baseline
            </span>
          </div>
          <input
            type="range"
            min="1.0"
            max="5.0"
            step="0.5"
            value={params.trafficMultiplier}
            onChange={(e) => handleTrafficChange(parseFloat(e.target.value))}
            className="w-full accent-blue-500"
          />
          <div className="flex justify-between text-[10px] text-slate-400 font-mono">
            <span>1.0× (Baseline 120 RPS)</span>
            <span>2.5×</span>
            <span>5.0× (Peak 600 RPS)</span>
          </div>
        </div>

        {/* Control 2: Failure Scenario Radio Options */}
        <div className="space-y-2">
          <label className="font-medium text-xs text-slate-200 block">
            Failure Scenario Simulation
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Option A: No failure */}
            <label 
              className={`flex flex-col p-3 rounded-lg border cursor-pointer transition-all ${
                params.failureScenario === 'none'
                  ? 'bg-blue-950/30 border-blue-500/60 text-white shadow-[0_0_12px_rgba(37,99,235,0.15)]'
                  : 'bg-[#0E1526] border-[#1F2E45] text-slate-300 hover:border-[#2D3F5D]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  No Failure
                </span>
                <input 
                  type="radio" 
                  name="failureScenario"
                  checked={params.failureScenario === 'none'}
                  onChange={() => handleScenarioChange('none')}
                  className="accent-blue-500"
                />
              </div>
              <span className="text-[11px] text-slate-400">All nodes and pods stay fully operational</span>
            </label>

            {/* Option B: One pod fails */}
            <label 
              className={`flex flex-col p-3 rounded-lg border cursor-pointer transition-all ${
                params.failureScenario === 'pod_failure'
                  ? 'bg-blue-950/30 border-blue-500/60 text-white shadow-[0_0_12px_rgba(37,99,235,0.15)]'
                  : 'bg-[#0E1526] border-[#1F2E45] text-slate-300 hover:border-[#2D3F5D]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  One Pod Fails
                </span>
                <input 
                  type="radio" 
                  name="failureScenario"
                  checked={params.failureScenario === 'pod_failure'}
                  onChange={() => handleScenarioChange('pod_failure')}
                  className="accent-blue-500"
                />
              </div>
              <span className="text-[11px] text-slate-400">Sudden crash & restart penalty on Product API</span>
            </label>

            {/* Option C: One node fails */}
            <label 
              className={`flex flex-col p-3 rounded-lg border cursor-pointer transition-all ${
                params.failureScenario === 'node_failure'
                  ? 'bg-blue-950/30 border-blue-500/60 text-white shadow-[0_0_12px_rgba(37,99,235,0.15)]'
                  : 'bg-[#0E1526] border-[#1F2E45] text-slate-300 hover:border-[#2D3F5D]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <ServerOff className="w-3.5 h-3.5 text-rose-400" />
                  One Node Fails
                </span>
                <input 
                  type="radio" 
                  name="failureScenario"
                  checked={params.failureScenario === 'node_failure'}
                  onChange={() => handleScenarioChange('node_failure')}
                  className="accent-blue-500"
                />
              </div>
              <span className="text-[11px] text-slate-400">Node eviction and pod rescheduling delay</span>
            </label>
          </div>

          {/* Node failure explanation / limitation */}
          {params.failureScenario === 'node_failure' && (
            <div className="p-2.5 rounded-md bg-amber-950/20 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <strong>Cluster Limitation Notice:</strong> Single-node environments (standard Minikube or Docker Desktop) cannot safely terminate the primary host node. In this mode, the digital twin calculates simulated capacity loss without physically cordoning the host machine.
              </div>
            </div>
          )}
        </div>

        {/* Control 3: Memory per Replica */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-xs">
            <label className="font-medium text-slate-200 flex items-center gap-1.5">
              <span>Memory Limit per Replica</span>
              <span className="text-slate-400 font-normal">(Cgroup OOM threshold)</span>
            </label>
            <span className="font-mono text-xs font-bold text-purple-400 bg-purple-950/80 px-2.5 py-0.5 rounded border border-purple-500/40">
              {params.memoryPerReplicaMiB} MiB
            </span>
          </div>
          <input
            type="range"
            min="256"
            max="1024"
            step="128"
            value={params.memoryPerReplicaMiB}
            onChange={(e) => handleMemoryChange(parseInt(e.target.value, 10))}
            className="w-full accent-purple-500"
          />
          <div className="flex justify-between text-[10px] text-slate-400 font-mono">
            <span>256 MiB (Tight limit)</span>
            <span>512 MiB (Default)</span>
            <span>1024 MiB (Generous)</span>
          </div>
        </div>

        {/* Validation Errors */}
        {validationError && (
          <div className="p-2 text-xs text-rose-400 bg-rose-950/30 border border-rose-500/40 rounded">
            {validationError}
          </div>
        )}

        {/* Action Controls */}
        <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
          <button
            type="submit"
            disabled={isLoading}
            className="w-full sm:flex-1 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white text-xs font-semibold tracking-wide flex items-center justify-center gap-2 transition-all shadow-md shadow-blue-600/30 disabled:opacity-50"
          >
            {isLoading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Calculating Predictions...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-white" />
                <span>Run Digital Twin Simulation</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onExecuteExperimentModal}
            className="w-full sm:w-auto py-2.5 px-4 rounded-lg bg-[#162238] hover:bg-[#1C2C4A] border border-[#2D3F5D] text-slate-200 text-xs font-medium flex items-center justify-center gap-2 transition-all hover:border-slate-400"
          >
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <span>Execute Live Experiment</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-400 text-center">
          <Info className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
          Simulations run locally via the Digital Twin mathematical model. Real cluster workloads will not be modified without explicit confirmation.
        </p>
      </form>
    </div>
  );
};
