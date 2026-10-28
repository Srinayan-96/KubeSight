import React from 'react';
import { History, CheckCircle2 } from 'lucide-react';
import type { ExperimentRecord } from '../types';

interface ComparisonTableProps {
  records: ExperimentRecord[];
}

export const ComparisonTable: React.FC<ComparisonTableProps> = ({ records }) => {
  return (
    <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-5 shadow-lg space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#1F2E45] gap-2">
        <div>
          <h2 className="text-sm font-semibold tracking-wide text-white flex items-center gap-2">
            <History className="w-4 h-4 text-blue-400" />
            Experiment History & Prediction vs. Actual Accuracy
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Historical validation comparing Digital Twin model forecasts with real Kubernetes measurements
          </p>
        </div>
        <div className="text-[11px] font-mono text-slate-400 bg-[#0E1526] px-2.5 py-1 rounded border border-[#1F2E45]">
          Formula: <span className="text-blue-300">MAPE = (|Actual - Predicted| / Actual) × 100%</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1F2E45] text-slate-400 font-mono text-[11px]">
              <th className="py-2.5 px-3">Experiment ID</th>
              <th className="py-2.5 px-3">Scenario</th>
              <th className="py-2.5 px-3">Traffic</th>
              <th className="py-2.5 px-3">Pred. CPU</th>
              <th className="py-2.5 px-3">Act. CPU</th>
              <th className="py-2.5 px-3">Forecast Error</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Execution</th>
              <th className="py-2.5 px-3">Duration</th>
              <th className="py-2.5 px-3">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1F2E45]/60 font-mono">
            {records.map((r) => (
              <tr key={r.experimentId} className="hover:bg-[#162238]/50 transition-colors">
                <td className="py-2.5 px-3 font-semibold text-blue-400">
                  {r.experimentId}
                </td>
                <td className="py-2.5 px-3 font-sans text-slate-200">
                  {r.scenario}
                </td>
                <td className="py-2.5 px-3 text-slate-300">
                  {r.trafficMultiplier}×
                </td>
                <td className="py-2.5 px-3 text-slate-300">
                  {typeof r.predictedCpu === 'number' ? `${r.predictedCpu.toFixed(2)} c` : '—'}
                </td>
                <td className="py-2.5 px-3 text-slate-200">
                  {typeof r.actualCpu === 'number' ? `${r.actualCpu.toFixed(2)} c` : '—'}
                </td>
                <td className="py-2.5 px-3">
                  {r.predictionError ? (
                    <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                      parseFloat(r.predictionError) < 10 
                        ? 'bg-emerald-950/40 text-emerald-400 border border-emerald-500/30' 
                        : 'bg-amber-950/40 text-amber-300 border border-amber-500/30'
                    }`}>
                      ±{r.predictionError}
                    </span>
                  ) : (
                    <span className="text-slate-400">Model only</span>
                  )}
                </td>
                <td className="py-2.5 px-3">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-blue-950/40 border border-blue-500/30 text-blue-300 font-sans">
                    <CheckCircle2 className="w-3 h-3 text-blue-400" />
                    {r.predictionStatus}
                  </span>
                </td>
                <td className="py-2.5 px-3">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-sans ${
                    r.executionStatus === 'MEASURED' 
                      ? 'bg-emerald-950/40 text-emerald-400 border border-emerald-500/30' 
                      : 'bg-[#162238] text-slate-400 border border-[#1F2E45]'
                  }`}>
                    {r.executionStatus === 'MEASURED' ? 'Measured in Cluster' : 'Predicted Only'}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-slate-400">
                  {r.duration}
                </td>
                <td className="py-2.5 px-3 text-slate-400 text-[10px]">
                  {r.timestamp}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
