import React from 'react';
import { History } from 'lucide-react';
import type { ExperimentRecord } from '../types';

interface ComparisonTableProps {
  records: ExperimentRecord[];
}

export const ComparisonTable: React.FC<ComparisonTableProps> = ({ records }) => {
  return (
    <div className="rounded space-y-4" style={{ background: '#141414', border: '1px solid #1f1f1f' }}>
      {/* Header */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between px-5 py-3.5 gap-2"
        style={{ borderBottom: '1px solid #1f1f1f' }}
      >
        <div>
          <h2 className="text-xs font-semibold flex items-center gap-2" style={{ color: '#f0f0f0' }}>
            <History className="w-3.5 h-3.5" style={{ color: '#4f86c6' }} />
            Experiment History &amp; Prediction vs. Actual Accuracy
          </h2>
          <p className="text-[11px] mt-0.5" style={{ color: '#5a5a5a' }}>
            Historical validation comparing Digital Twin forecasts with real Kubernetes measurements
          </p>
        </div>
        <div
          className="text-[11px] font-mono px-2.5 py-1 rounded"
          style={{ background: '#111', border: '1px solid #1f1f1f', color: '#5a5a5a' }}
        >
          MAPE = <span style={{ color: '#4f86c6' }}>|Actual − Predicted| / Actual × 100%</span>
        </div>
      </div>

      <div className="overflow-x-auto px-5 pb-5">
        <table className="w-full text-left text-xs">
          <thead>
            <tr style={{ borderBottom: '1px solid #1f1f1f' }}>
              {[
                'Experiment ID',
                'Scenario',
                'Traffic',
                'Pred. CPU',
                'Act. CPU',
                'Forecast Error',
                'Status',
                'Execution',
                'Duration',
                'Timestamp',
              ].map((h) => (
                <th
                  key={h}
                  className="pb-2.5 px-3 text-[10px] uppercase tracking-widest font-medium"
                  style={{ color: '#4d4d4d' }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono">
            {records.map((r) => (
              <tr
                key={r.experimentId}
                className="transition-colors"
                style={{ borderBottom: '1px solid #1a1a1a' }}
                onMouseEnter={e => { (e.currentTarget as HTMLTableRowElement).style.background = '#161616'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLTableRowElement).style.background = 'transparent'; }}
              >
                <td className="py-2.5 px-3 font-semibold" style={{ color: '#4f86c6' }}>
                  {r.experimentId}
                </td>
                <td className="py-2.5 px-3 font-sans" style={{ color: '#f0f0f0' }}>
                  {r.scenario}
                </td>
                <td className="py-2.5 px-3" style={{ color: '#8c8c8c' }}>
                  {r.trafficMultiplier}×
                </td>
                <td className="py-2.5 px-3" style={{ color: '#8c8c8c' }}>
                  {typeof r.predictedCpu === 'number' ? `${r.predictedCpu.toFixed(2)} c` : '—'}
                </td>
                <td className="py-2.5 px-3" style={{ color: '#f0f0f0' }}>
                  {typeof r.actualCpu === 'number' ? `${r.actualCpu.toFixed(2)} c` : '—'}
                </td>
                <td className="py-2.5 px-3">
                  {r.predictionError ? (
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px]"
                      style={
                        parseFloat(r.predictionError) < 10
                          ? { background: '#152d1e', border: '1px solid #205c3a', color: '#6abf8a' }
                          : { background: '#2d2015', border: '1px solid #5c4020', color: '#d4a373' }
                      }
                    >
                      ±{r.predictionError}
                    </span>
                  ) : (
                    <span style={{ color: '#4d4d4d' }}>Model only</span>
                  )}
                </td>
                <td className="py-2.5 px-3">
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-sans"
                    style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', color: '#5a5a5a' }}
                  >
                    {r.predictionStatus}
                  </span>
                </td>
                <td className="py-2.5 px-3">
                  <span
                    className="px-1.5 py-0.5 rounded text-[10px] font-sans"
                    style={
                      r.executionStatus === 'MEASURED' || r.executionStatus === 'COMPLETED_VERIFIED'
                        ? { background: '#152d1e', border: '1px solid #205c3a', color: '#6abf8a' }
                        : { background: '#1a1a1a', border: '1px solid #2a2a2a', color: '#5a5a5a' }
                    }
                  >
                    {r.executionStatus === 'MEASURED' || r.executionStatus === 'COMPLETED_VERIFIED' ? 'Measured' : 'Predicted Only'}
                  </span>
                </td>
                <td className="py-2.5 px-3" style={{ color: '#5a5a5a' }}>
                  {r.duration}
                </td>
                <td className="py-2.5 px-3 text-[10px]" style={{ color: '#4d4d4d' }}>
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
