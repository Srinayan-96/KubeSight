import React from 'react';
import { History, CheckCircle2, AlertTriangle, ArrowUpRight, TrendingUp } from 'lucide-react';
import type { ExperimentRecord } from '../types';

interface ComparisonTableProps {
  records: ExperimentRecord[];
}

export const ComparisonTable: React.FC<ComparisonTableProps> = ({ records }) => {
  return (
    <div className="buildly-card p-6 relative overflow-hidden space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/[0.06] gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
            <History className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white tracking-tight">
              Experiment History &amp; Twin Accuracy Validation
            </h2>
            <p className="text-[11px] text-slate-400">
              Comparing Digital Twin forecasts against real Kubernetes telemetry
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-slate-300">
            Accuracy Formula: <span className="text-orange-400 font-semibold">100% − MAPE</span>
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/[0.06] text-slate-500 font-semibold text-[11px] uppercase tracking-wider">
              <th className="pb-3 px-3">Run ID</th>
              <th className="pb-3 px-3">Scenario</th>
              <th className="pb-3 px-3">Traffic</th>
              <th className="pb-3 px-3">Twin Pred.</th>
              <th className="pb-3 px-3">Act. Measured</th>
              <th className="pb-3 px-3">Forecast Error</th>
              <th className="pb-3 px-3">Result</th>
              <th className="pb-3 px-3">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04] font-mono">
            {records.map((r) => {
              const errorNum = r.predictionError ? parseFloat(r.predictionError) : null;
              const isAccurate = errorNum !== null && errorNum < 5.0;

              return (
                <tr
                  key={r.experimentId}
                  className="hover:bg-white/[0.02] transition-colors"
                >
                  <td className="py-3 px-3 font-semibold text-orange-400">
                    {r.experimentId}
                  </td>
                  <td className="py-3 px-3 font-sans font-medium text-white">
                    {r.scenario}
                  </td>
                  <td className="py-3 px-3 text-slate-400">
                    {r.trafficMultiplier}×
                  </td>
                  <td className="py-3 px-3 text-slate-300">
                    {typeof r.predictedCpu === 'number'
                      ? `${r.predictedCpu.toFixed(2)} c`
                      : '—'}
                  </td>
                  <td className="py-3 px-3 text-white font-semibold">
                    {typeof r.actualCpu === 'number'
                      ? `${r.actualCpu.toFixed(2)} c`
                      : '—'}
                  </td>
                  <td className="py-3 px-3">
                    {r.predictionError ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          isAccurate
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />±{r.predictionError}
                      </span>
                    ) : (
                      <span className="text-slate-500 font-sans text-[11px]">Twin Model</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        r.predictionStatus === 'SUCCESS'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {r.predictionStatus}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-400 text-[11px]">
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
