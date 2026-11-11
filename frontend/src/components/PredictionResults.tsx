import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  CartesianGrid,
} from 'recharts';
import {
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Cpu,
  HardDrive,
  Layers,
  Clock,
  FileText,
  AlertOctagon,
} from 'lucide-react';
import type { SimulationPrediction } from '../types';

interface PredictionResultsProps {
  prediction: SimulationPrediction;
}

function getRiskStyle(risk: string): { bg: string; border: string; text: string; icon: React.ElementType } {
  switch (risk) {
    case 'CRITICAL':
      return { bg: '#2d1515', border: '#5c2020', text: '#e57373', icon: AlertOctagon };
    case 'HIGH':
      return { bg: '#2d2015', border: '#5c4020', text: '#d4a373', icon: AlertTriangle };
    case 'MODERATE':
      return { bg: '#2d2b15', border: '#5c5020', text: '#c8b560', icon: AlertTriangle };
    default:
      return { bg: '#152d1e', border: '#205c3a', text: '#6abf8a', icon: CheckCircle };
  }
}

function getCapacityColor(pct: number): string {
  if (pct > 90) return '#c0404a';
  if (pct > 75) return '#c0864a';
  return '#3d9970';
}

export const PredictionResults: React.FC<PredictionResultsProps> = ({ prediction }) => {
  const riskStyle = getRiskStyle(prediction.riskLevel);
  const RiskIcon = riskStyle.icon;

  return (
    <div className="rounded space-y-5" style={{ background: '#141414', border: '1px solid #1f1f1f' }}>
      {/* Header */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between px-5 py-3.5 gap-3"
        style={{ borderBottom: '1px solid #1f1f1f' }}
      >
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-3.5 h-3.5" style={{ color: '#7c5cad' }} />
            <h2 className="text-xs font-semibold" style={{ color: '#f0f0f0' }}>
              Digital Twin Simulation Forecast
            </h2>
            <span
              className="font-mono text-[10px] px-2 py-0.5 rounded"
              style={{ background: '#1a1a1a', border: '1px solid #262626', color: '#5a5a5a' }}
            >
              ID: {prediction.id}
            </span>
          </div>
          <p className="text-[11px] mt-0.5" style={{ color: '#5a5a5a' }}>
            Scenario: {prediction.scenarioDescription}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold"
            style={{ background: riskStyle.bg, border: `1px solid ${riskStyle.border}`, color: riskStyle.text }}
          >
            <RiskIcon className="w-3.5 h-3.5" />
            <span>Risk: {prediction.riskLevel}</span>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-mono" style={{ color: '#4d4d4d' }}>
            <Clock className="w-3 h-3" />
            <span>{prediction.timestamp}</span>
          </div>
        </div>
      </div>

      <div className="px-5 pb-5 space-y-5">
        {/* 4 Metric cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3 rounded" style={{ background: '#111', border: '1px solid #1f1f1f' }}>
            <div className="flex items-center gap-1 text-[11px] mb-1" style={{ color: '#5a5a5a' }}>
              <Cpu className="w-3 h-3" /> Est. CPU Demand
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-xl font-bold font-mono" style={{ color: '#f0f0f0' }}>
                {prediction.estimatedCpuDemandCores.toFixed(2)}
              </span>
              <span className="text-xs font-mono" style={{ color: '#5a5a5a' }}>cores</span>
            </div>
            <span className="text-[10px] block mt-1" style={{ color: '#4d4d4d' }}>
              Baseline: {prediction.baselineCpuCores.toFixed(2)} cores
            </span>
          </div>

          <div className="p-3 rounded" style={{ background: '#111', border: '1px solid #1f1f1f' }}>
            <div className="flex items-center gap-1 text-[11px] mb-1" style={{ color: '#5a5a5a' }}>
              <HardDrive className="w-3 h-3" /> Est. Memory
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-xl font-bold font-mono" style={{ color: '#f0f0f0' }}>
                {prediction.estimatedMemoryDemandMiB.toFixed(0)}
              </span>
              <span className="text-xs font-mono" style={{ color: '#5a5a5a' }}>MiB</span>
            </div>
            <span className="text-[10px] block mt-1" style={{ color: '#4d4d4d' }}>
              Baseline: {prediction.baselineMemoryMiB.toFixed(0)} MiB
            </span>
          </div>

          <div className="p-3 rounded" style={{ background: '#111', border: '1px solid #1f1f1f' }}>
            <div className="flex items-center gap-1 text-[11px] mb-1" style={{ color: '#5a5a5a' }}>
              <Layers className="w-3 h-3" /> Req. Replicas
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-xl font-bold font-mono" style={{ color: '#f0f0f0' }}>
                {prediction.estimatedReplicasRequired}
              </span>
              <span className="text-xs font-mono" style={{ color: '#5a5a5a' }}>pods</span>
            </div>
            <span className="text-[10px] block mt-1" style={{ color: '#4d4d4d' }}>
              Baseline: {prediction.baselineReplicas} pods
            </span>
          </div>

          <div className="p-3 rounded" style={{ background: '#111', border: '1px solid #1f1f1f' }}>
            <div className="text-[11px] mb-1" style={{ color: '#5a5a5a' }}>Cluster Headroom</div>
            <div className="flex items-baseline gap-1">
              <span
                className="text-xl font-bold font-mono"
                style={{ color: getCapacityColor(prediction.capacityUtilizationPercent) }}
              >
                {prediction.capacityUtilizationPercent.toFixed(0)}%
              </span>
              <span className="text-xs font-mono" style={{ color: '#5a5a5a' }}>utilized</span>
            </div>
            <span className="text-[10px] block mt-1" style={{ color: '#4d4d4d' }}>
              {100 - prediction.capacityUtilizationPercent > 0
                ? `${(100 - prediction.capacityUtilizationPercent).toFixed(0)}% safe reserve`
                : 'Overcapacity risk'}
            </span>
          </div>
        </div>

        {/* Bar Chart */}
        <div className="p-4 rounded" style={{ background: '#111', border: '1px solid #1f1f1f' }}>
          <h3 className="text-[10px] uppercase tracking-widest flex items-center justify-between mb-3" style={{ color: '#4d4d4d' }}>
            <span>Resource Dimension Comparison: Baseline vs. Predicted</span>
            <span className="font-normal text-[10px] font-mono">Normalized Units</span>
          </h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={prediction.chartData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f1f1f" vertical={false} />
                <XAxis dataKey="metric" stroke="#4d4d4d" fontSize={11} tickLine={false} />
                <YAxis stroke="#4d4d4d" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1a1a1a',
                    borderColor: '#2a2a2a',
                    borderRadius: '4px',
                    fontSize: '12px',
                    color: '#f0f0f0',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px', color: '#8c8c8c' }} />
                <Bar dataKey="baseline" name="Baseline Value" fill="#4f86c6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="predicted" name="Predicted Demand" fill="#c0864a" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Bottlenecks + Assumptions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3.5 rounded space-y-2" style={{ background: '#111', border: '1px solid #1f1f1f' }}>
            <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: '#f0f0f0' }}>
              <AlertTriangle className="w-3.5 h-3.5" style={{ color: '#c0864a' }} />
              Risk &amp; Capacity Bottlenecks
            </span>
            <p className="text-xs leading-relaxed" style={{ color: '#8c8c8c' }}>
              {prediction.riskExplanation}
            </p>
            <div className="mt-2 space-y-1.5">
              {prediction.potentialBottlenecks.map((bottleneck, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 text-xs px-2.5 py-1.5 rounded"
                  style={{ background: '#1f1515', border: '1px solid #3a2020', borderLeft: '3px solid #c0404a', color: '#c08080' }}
                >
                  <span>{bottleneck}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded space-y-2" style={{ background: '#111', border: '1px solid #1f1f1f' }}>
            <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: '#f0f0f0' }}>
              <FileText className="w-3.5 h-3.5" style={{ color: '#4f86c6' }} />
              Simulation Model Assumptions
            </span>
            <ul className="text-xs space-y-1.5 list-disc pl-4 leading-relaxed" style={{ color: '#8c8c8c' }}>
              {prediction.modelAssumptions.map((assumption, i) => (
                <li key={i}>{assumption}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
