/**
 * StepperNav — The top progress bar showing which step the user is on.
 * Steps are numbered 1–6. Completed steps are clickable to go back.
 * Future steps are locked until their prerequisites are met.
 */
import React from 'react';
import { Check } from 'lucide-react';

export interface StepDef {
  id: number;
  label: string;
  shortLabel: string;
}

export const STEPS: StepDef[] = [
  { id: 1, label: 'Enter Platform',      shortLabel: 'Start'      },
  { id: 2, label: 'Add YAML',            shortLabel: 'YAML'       },
  { id: 3, label: 'Create Sandbox',      shortLabel: 'Sandbox'    },
  { id: 4, label: 'Resilience Tests',    shortLabel: 'Tests'      },
  { id: 5, label: 'What-If Simulator',   shortLabel: 'Simulate'   },
  { id: 6, label: 'Recommendations',     shortLabel: 'Report'     },
];

interface StepperNavProps {
  currentStep: number;
  maxReachedStep: number;         // highest step the user has unlocked
  onNavigate: (step: number) => void;
}

export const StepperNav: React.FC<StepperNavProps> = ({
  currentStep,
  maxReachedStep,
  onNavigate,
}) => {
  return (
    <nav className="flex items-center gap-0 overflow-x-auto px-6 py-3 border-b border-[#1a202c] bg-[#0d1017] select-none">
      {STEPS.map((step, idx) => {
        const isCompleted = step.id < currentStep;
        const isActive    = step.id === currentStep;
        const isReachable = step.id <= maxReachedStep;
        const isLast      = idx === STEPS.length - 1;

        return (
          <React.Fragment key={step.id}>
            {/* Step bubble */}
            <button
              onClick={() => isReachable && onNavigate(step.id)}
              disabled={!isReachable}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap flex-shrink-0 ${
                isActive
                  ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                  : isCompleted
                  ? 'text-emerald-400 hover:bg-emerald-500/10 cursor-pointer'
                  : isReachable
                  ? 'text-slate-300 hover:bg-slate-800/60 cursor-pointer'
                  : 'text-slate-600 cursor-not-allowed'
              }`}
              title={!isReachable ? 'Complete previous steps to unlock' : undefined}
            >
              {/* Circle indicator */}
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0 border ${
                  isActive
                    ? 'bg-blue-600 border-blue-400 text-white'
                    : isCompleted
                    ? 'bg-emerald-600/30 border-emerald-500/50 text-emerald-400'
                    : isReachable
                    ? 'bg-slate-800 border-slate-600 text-slate-400'
                    : 'bg-[#0d1017] border-slate-700 text-slate-600'
                }`}
              >
                {isCompleted ? <Check className="w-3 h-3" /> : step.id}
              </span>
              <span className="hidden sm:inline">{step.label}</span>
              <span className="sm:hidden">{step.shortLabel}</span>
            </button>

            {/* Connector line */}
            {!isLast && (
              <div
                className={`w-6 h-px mx-1 flex-shrink-0 transition-colors ${
                  step.id < currentStep ? 'bg-emerald-700/60' : 'bg-slate-700/60'
                }`}
              />
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
};
