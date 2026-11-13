import React from 'react';
import { History, CheckCircle2 } from 'lucide-react';
import type { ExperimentRecord } from '../types';

interface ComparisonTableProps {
  records: ExperimentRecord[];
}

export const ComparisonTable: React.FC<ComparisonTableProps> = ({ records }) => {
  return (
    <div className="console-card p-5 space-y-3">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#1e2433] gap-2">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-blue-400" />
          <div>
            <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
              Simulation vs. Measured Telemetry History
            </h2>
            <p className="text-[11px] text-slate-400">
              Historical accuracy verification comparing Twin forecasts with actual Kubernetes metrics
            </p>
          </div>
        </div>
        <div>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400">
            MAPE Validation
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1e2433] text-slate-500 font-medium text-[11px] uppercase tracking-wider">
              <th className="pb-2.5 px-3">Run ID</th>
              <th className="pb-2.5 px-3">Scenario</th>
              <th className="pb-2.5 px-3">Traffic</th>
              <th className="pb-2.5 px-3">Twin Pred.</th>
              <th className="pb-2.5 px-3">Measured</th>
              <th className="pb-2.5 px-3">Error</th>
              <th className="pb-2.5 px-3">Status</th>
              <th className="pb-2.5 px-3">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#181c27] font-mono">
            {records.map((r) => {
              const errorNum = r.predictionError ? parseFloat(r.predictionError) : null;
              const isAccurate = errorNum !== null && errorNum < 5.0;

              return (
                <tr
                  key={r.experimentId}
                  className="hover:bg-[#141824] transition-colors"
                >
                  <td className="py-2.5 px-3 font-medium text-blue-400">
                    {r.experimentId}
                  </td>
                  <td className="py-2.5 px-3 font-sans text-white">
                    {r.scenario}
                  </td>
                  <td className="py-2.5 px-3 text-slate-400">
                    {r.trafficMultiplier}×
                  </td>
                  <td className="py-2.5 px-3 text-slate-300">
                    {typeof r.predictedCpu === 'number'
                      ? `${r.predictedCpu.toFixed(2)} c`
                      : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-white font-medium">
                    {typeof r.actualCpu === 'number'
                      ? `${r.actualCpu.toFixed(2)} c`
                      : '—'}
                  </td>
                  <td className="py-2.5 px-3">
                    {r.predictionError ? (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] ${
                          isAccurate
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />±{r.predictionError}
                      </span>
                    ) : (
                      <span className="text-slate-600 font-sans text-[11px]">Model only</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                        r.predictionStatus === 'SUCCESS'
                          ? 'bg-slate-800 text-slate-300'
                          : 'bg-amber-900/30 text-amber-300'
                      }`}
                    >
                      {r.predictionStatus}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-500 text-[11px]">
                    {r.timestamp}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
