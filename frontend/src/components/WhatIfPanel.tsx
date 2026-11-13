import React, { useState } from 'react';
import {
  Sliders,
  Play,
  Flame,
  ServerOff,
  CheckCircle2,
  Sparkles,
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
  isLiveCluster,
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
      label: 'Healthy Normal',
      desc: 'All pods & nodes operational without injected chaos',
      icon: CheckCircle2,
      badge: 'Baseline',
    },
    {
      id: 'pod_failure',
      label: 'Pod Kill Chaos',
      desc: 'Instant crash on Product API; test restart penalty & PDB',
      icon: Flame,
      badge: 'Failover',
    },
    {
      id: 'node_failure',
      label: 'Node Eviction',
      desc: 'Simulate worker node drain and scheduling contention',
      icon: ServerOff,
      badge: 'Disaster',
    },
  ];

  return (
    <div className="buildly-card p-6 relative overflow-hidden flex flex-col justify-between h-full">
      {/* Glow highlight */}
      <div className="absolute top-0 right-0 w-36 h-36 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />

      <div>
        {/* Card Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.06] mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">
                What-If Scenario Simulator
              </h2>
              <p className="text-[11px] text-slate-400">
                Predict cluster capacity impact before production release
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-orange-500/10 text-orange-400 border border-orange-500/30">
            <Sparkles className="w-3 h-3 text-orange-400" />
            AI Twin Engine
          </span>
        </div>

        {/* Traffic Multiplier Slider */}
        <div className="space-y-3 mb-6">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-300">
              Simulated Traffic Load Surge
            </label>
            <span className="px-3 py-0.5 rounded-full text-xs font-mono font-bold bg-orange-500/20 text-orange-400 border border-orange-500/30">
              {params.trafficMultiplier.toFixed(1)}× Baseline Load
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

          {/* Quick Preset Pills */}
          <div className="flex items-center gap-2 pt-1">
            {[
              { val: 1.0, label: '1.0× Normal' },
              { val: 2.0, label: '2.0× Peak' },
              { val: 3.5, label: '3.5× Spike' },
              { val: 5.0, label: '5.0× Stress' },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => handleTrafficChange(preset.val)}
                className={`px-3 py-1 rounded-full text-[11px] font-medium transition-all ${
                  params.trafficMultiplier === preset.val
                    ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/40'
                    : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.08] hover:text-slate-200 border border-white/[0.06]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Failure Scenario Cards */}
        <div className="space-y-2 mb-6">
          <label className="text-xs font-semibold text-slate-300 block mb-2">
            Chaos & Injected Failure Scenario
          </label>
          <div className="grid grid-cols-1 gap-2.5">
            {scenarios.map(({ id, label, desc, icon: Icon, badge }) => {
              const isSelected = params.failureScenario === id;
              return (
                <div
                  key={id}
                  onClick={() => handleScenarioChange(id)}
                  className={`p-3 rounded-xl cursor-pointer border transition-all flex items-center justify-between ${
                    isSelected
                      ? 'bg-gradient-to-r from-orange-500/15 to-transparent border-orange-500/40 shadow-sm'
                      : 'bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.05] hover:border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                        isSelected
                          ? 'bg-orange-500 text-white'
                          : 'bg-white/[0.05] text-slate-400'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div
                        className={`text-xs font-semibold ${
                          isSelected ? 'text-white' : 'text-slate-300'
                        }`}
                      >
                        {label}
                      </div>
                      <div className="text-[11px] text-slate-400 line-clamp-1">
                        {desc}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      isSelected
                        ? 'bg-orange-500/30 text-orange-300 border border-orange-500/50'
                        : 'bg-white/[0.05] text-slate-400'
                    }`}
                  >
                    {badge}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="pt-4 border-t border-white/[0.06] flex items-center gap-3">
        <button
          type="button"
          onClick={onRunSimulation}
          disabled={isLoading}
          className="btn-buildly-primary flex-1 py-2.5"
        >
          {isLoading ? (
            <>
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>Computing Twin Forecast...</span>
            </>
          ) : (
            <>
              <Zap className="w-4 h-4 fill-white text-white" />
              <span>Simulate Cluster Impact</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onExecuteExperimentModal}
          className="btn-buildly-ghost px-4 py-2.5 text-xs"
          title="Run live benchmark on cluster"
        >
          <FlaskConical className="w-3.5 h-3.5 text-orange-400" />
          <span>Execute</span>
        </button>
      </div>
    </div>
  );
};
