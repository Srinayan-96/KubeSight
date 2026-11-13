import React from 'react';
import {
  Sliders,
  Flame,
  ServerOff,
  CheckCircle2,
  Zap,
  FlaskConical,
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
  onExecuteExperimentModal,
}) => {
  const handleTrafficChange = (val: number) => {
    onParamsChange({ ...params, trafficMultiplier: val });
  };

  const handleScenarioChange = (scenario: FailureScenarioType) => {
    onParamsChange({ ...params, failureScenario: scenario });
  };

  const scenarios: {
    id: FailureScenarioType;
    label: string;
    desc: string;
    icon: React.ElementType;
    badge: string;
  }[] = [
    {
      id: 'none',
      label: 'Normal Steady-State',
      desc: 'All pods & nodes operate under normal conditions',
      icon: CheckCircle2,
      badge: 'Baseline',
    },
    {
      id: 'pod_failure',
      label: 'Product API Pod Crash',
      desc: 'Simulate container crash, restart delay, and probe latency',
      icon: Flame,
      badge: 'Failover',
    },
    {
      id: 'node_failure',
      label: 'Worker Node Drain',
      desc: 'Simulate worker node eviction and pod rescheduling',
      icon: ServerOff,
      badge: 'Eviction',
    },
  ];

  return (
    <div className="console-card p-5 flex flex-col justify-between h-full">
      <div>
        {/* Card Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#1e2433] mb-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-400" />
            <div>
              <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
                What-If Scenario Simulator
              </h2>
              <p className="text-[11px] text-slate-400">
                Stress parameters for capacity forecasting
              </p>
            </div>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
            M/M/c Engine
          </span>
        </div>

        {/* Traffic Multiplier Slider */}
        <div className="space-y-2 mb-5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-slate-300">
              Traffic Multiplier
            </label>
            <span className="px-2 py-0.5 rounded text-xs font-mono font-semibold bg-blue-600/20 text-blue-400 border border-blue-500/30">
              {params.trafficMultiplier.toFixed(1)}× Load
            </span>
          </div>

          <input
            type="range"
            min={1.0}
            max={5.0}
            step={0.5}
            value={params.trafficMultiplier}
            onChange={(e) => handleTrafficChange(parseFloat(e.target.value))}
            className="w-full"
          />

          {/* Quick Preset Buttons */}
          <div className="flex items-center gap-1.5 pt-1">
            {[
              { val: 1.0, label: '1.0× Normal' },
              { val: 2.0, label: '2.0× Peak' },
              { val: 3.5, label: '3.5× Surge' },
              { val: 5.0, label: '5.0× Stress' },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => handleTrafficChange(preset.val)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  params.trafficMultiplier === preset.val
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#181c27] text-slate-400 hover:text-slate-200 border border-[#23293a]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Failure Scenarios */}
        <div className="space-y-2 mb-5">
          <label className="text-xs font-medium text-slate-300 block mb-1.5">
            Chaos Injection Scenario
          </label>
          <div className="space-y-2">
            {scenarios.map(({ id, label, desc, icon: Icon, badge }) => {
              const isSelected = params.failureScenario === id;
              return (
                <div
                  key={id}
                  onClick={() => handleScenarioChange(id)}
                  className={`p-2.5 rounded-lg cursor-pointer border transition-colors flex items-center justify-between ${
                    isSelected
                      ? 'bg-blue-600/10 border-blue-500/40'
                      : 'bg-[#141722] border-[#1e2433] hover:border-[#2b3347]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 ${
                        isSelected ? 'text-blue-400' : 'text-slate-500'
                      }`}
                    />
                    <div>
                      <div
                        className={`text-xs font-medium ${
                          isSelected ? 'text-white' : 'text-slate-300'
                        }`}
                      >
                        {label}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {desc}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                    {badge}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="pt-3 border-t border-[#1e2433] flex items-center gap-2">
        <button
          type="button"
          onClick={onRunSimulation}
          disabled={isLoading}
          className="btn-console-primary flex-1 text-xs"
        >
          {isLoading ? (
            <span>Computing...</span>
          ) : (
            <>
              <Zap className="w-3.5 h-3.5" />
              <span>Run Simulation</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onExecuteExperimentModal}
          className="btn-console-secondary text-xs"
          title="Run live benchmark on cluster"
        >
          <FlaskConical className="w-3.5 h-3.5 text-slate-400" />
          <span>Execute</span>
        </button>
      </div>
    </div>
  );
};
