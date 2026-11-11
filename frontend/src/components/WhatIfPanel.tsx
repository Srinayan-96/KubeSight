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
  Flame,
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

  const scenarios: { id: FailureScenarioType; label: string; desc: string; icon: React.ElementType; iconColor: string }[] = [
    { id: 'none', label: 'No Failure', desc: 'All nodes and pods stay fully operational', icon: CheckCircle2, iconColor: '#3d9970' },
    { id: 'pod_failure', label: 'One Pod Fails', desc: 'Sudden crash & restart penalty on Product API', icon: Flame, iconColor: '#c0864a' },
    { id: 'node_failure', label: 'One Node Fails', desc: 'Node eviction and pod rescheduling delay', icon: ServerOff, iconColor: '#c0404a' },
  ];

  return (
    <div className="rounded relative" style={{ background: '#141414', border: '1px solid #1f1f1f' }}>
      {/* Header */}
      <div
        className="flex items-center justify-between px-5 py-3.5"
        style={{ borderBottom: '1px solid #1f1f1f' }}
      >
        <div className="flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5" style={{ color: '#5a5a5a' }} />
          <div>
            <h2 className="text-xs font-semibold" style={{ color: '#f0f0f0' }}>
              What-If Simulation Engine
            </h2>
            <p className="text-[11px]" style={{ color: '#5a5a5a' }}>
              Configure hypothetical stress parameters
            </p>
          </div>
        </div>
        <span
          className="text-[10px] font-mono px-2 py-0.5 rounded flex items-center gap-1"
          style={{ background: '#1a1a1a', border: '1px solid #262626', color: '#5a5a5a' }}
        >
          <Sparkles className="w-3 h-3" />
          {isLiveCluster ? 'Live Twin' : 'Deterministic'}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-5">
        {/* Traffic Slider */}
        <div className="space-y-2">
          <div className="text-[10px] uppercase tracking-widest mb-2" style={{ color: '#4d4d4d' }}>
            Traffic Increase Multiplier
          </div>
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: '#8c8c8c' }}>Incoming load factor</span>
            <span
              className="font-mono text-xs px-2 py-0.5 rounded"
              style={{ background: '#111', border: '1px solid #2a2a2a', color: '#f0f0f0' }}
            >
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
            className="w-full"
          />
          <div className="flex justify-between text-[10px] font-mono" style={{ color: '#4d4d4d' }}>
            <span>1.0× (120 RPS)</span>
            <span>2.5×</span>
            <span>5.0× (600 RPS)</span>
          </div>
        </div>

        {/* Failure Scenario */}
        <div className="space-y-2">
          <div className="text-[10px] uppercase tracking-widest mb-2" style={{ color: '#4d4d4d' }}>
            Failure Scenario Simulation
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {scenarios.map(({ id, label, desc, icon: Icon, iconColor }) => {
              const isActive = params.failureScenario === id;
              return (
                <label
                  key={id}
                  className="flex flex-col p-3 rounded cursor-pointer"
                  style={{
                    background: isActive ? '#1a1a1a' : '#111',
                    border: `1px solid ${isActive ? '#4f86c6' : '#1f1f1f'}`,
                    color: isActive ? '#f0f0f0' : '#8c8c8c',
                  }}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium flex items-center gap-1.5">
                      <Icon className="w-3.5 h-3.5" style={{ color: iconColor }} />
                      {label}
                    </span>
                    <input
                      type="radio"
                      name="failureScenario"
                      checked={isActive}
                      onChange={() => handleScenarioChange(id)}
                    />
                  </div>
                  <span className="text-[11px]" style={{ color: '#5a5a5a' }}>{desc}</span>
                </label>
              );
            })}
          </div>

          {params.failureScenario === 'node_failure' && (
            <div
              className="p-2.5 rounded text-xs flex items-start gap-2"
              style={{ background: '#1f1708', border: '1px solid #3a2a10', color: '#c0864a' }}
            >
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: '#c0864a' }} />
              <div>
                <strong>Cluster Limitation Notice:</strong> Single-node environments cannot safely terminate the primary host node.
                The digital twin calculates simulated capacity loss without physically cordoning the host machine.
              </div>
            </div>
          )}
        </div>

        {/* Memory Slider */}
        <div className="space-y-2">
          <div className="text-[10px] uppercase tracking-widest mb-2" style={{ color: '#4d4d4d' }}>
            Memory Limit per Replica
          </div>
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: '#8c8c8c' }}>Cgroup OOM threshold</span>
            <span
              className="font-mono text-xs px-2 py-0.5 rounded"
              style={{ background: '#111', border: '1px solid #2a2a2a', color: '#f0f0f0' }}
            >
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
            className="w-full"
          />
          <div className="flex justify-between text-[10px] font-mono" style={{ color: '#4d4d4d' }}>
            <span>256 MiB (Tight)</span>
            <span>512 MiB (Default)</span>
            <span>1024 MiB</span>
          </div>
        </div>

        {/* Validation error */}
        {validationError && (
          <div
            className="p-2 text-xs rounded"
            style={{ background: '#2d1515', border: '1px solid #5c2020', color: '#e57373' }}
          >
            {validationError}
          </div>
        )}

        {/* Actions */}
        <div className="pt-1 flex flex-col sm:flex-row items-center gap-3">
          <button
            type="submit"
            disabled={isLoading}
            className="w-full sm:flex-1 py-2.5 px-4 rounded text-xs font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            style={{ background: '#4f86c6', color: '#fff' }}
            onMouseEnter={e => { if (!isLoading) (e.currentTarget as HTMLButtonElement).style.background = '#5a90d0'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = '#4f86c6'; }}
          >
            {isLoading ? (
              <>
                <div
                  className="w-4 h-4 border-2 rounded-full animate-spin"
                  style={{ borderColor: 'rgba(255,255,255,0.3)', borderTopColor: '#fff' }}
                />
                <span>Calculating...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>Run Digital Twin Simulation</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onExecuteExperimentModal}
            className="w-full sm:w-auto py-2.5 px-4 rounded text-xs font-medium flex items-center justify-center gap-2 transition-colors"
            style={{ background: 'transparent', border: '1px solid #333', color: '#c0c0c0' }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#555'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#333'; }}
          >
            <ShieldAlert className="w-3.5 h-3.5" style={{ color: '#c0864a' }} />
            <span>Execute Live Experiment</span>
          </button>
        </div>

        <p className="text-[11px] text-center" style={{ color: '#4d4d4d' }}>
          <Info className="w-3 h-3 inline mr-1" />
          Simulations run locally via Digital Twin model — real workloads unmodified without confirmation.
        </p>
      </form>
    </div>
  );
};
