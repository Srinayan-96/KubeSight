import React from 'react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer, 
  Legend, 
  CartesianGrid 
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
  AlertOctagon
} from 'lucide-react';
import type { SimulationPrediction } from '../types';

interface PredictionResultsProps {
  prediction: SimulationPrediction;
}

export const PredictionResults: React.FC<PredictionResultsProps> = ({ prediction }) => {
  const getRiskColor = (risk: string) => {
    switch (risk) {
      case 'CRITICAL':
        return {
          badge: 'bg-rose-950/60 border-rose-500/50 text-rose-300',
          icon: AlertOctagon,
        };
      case 'HIGH':
        return {
          badge: 'bg-amber-950/60 border-amber-500/50 text-amber-300',
          icon: AlertTriangle,
        };
      case 'MODERATE':
        return {
          badge: 'bg-yellow-950/60 border-yellow-500/50 text-yellow-300',
          icon: AlertTriangle,
        };
      default:
        return {
          badge: 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300',
          icon: CheckCircle,
        };
    }
  };

  const riskStyle = getRiskColor(prediction.riskLevel);
  const RiskIcon = riskStyle.icon;

  return (
    <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-5 shadow-lg space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#1F2E45] gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-400" />
              Digital Twin Simulation Forecast
            </h2>
            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#162238] border border-[#1F2E45] text-slate-300">
              ID: {prediction.id}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Scenario: {prediction.scenarioDescription}
          </p>
        </div>

        {/* Risk Badge */}
        <div className="flex items-center gap-2">
          <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold ${riskStyle.badge}`}>
            <RiskIcon className="w-3.5 h-3.5" />
            <span>Risk Level: {prediction.riskLevel}</span>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-slate-400 font-mono">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>{prediction.timestamp}</span>
          </div>
        </div>
      </div>

      {/* 4 Forecast Metric Badges */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* Metric 1: CPU Demand */}
        <div className="bg-[#0E1526] border border-[#1F2E45] p-3 rounded-lg">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span className="flex items-center gap-1">
              <Cpu className="w-3.5 h-3.5 text-indigo-400" /> Est. CPU Demand
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold font-mono text-white">
              {prediction.estimatedCpuDemandCores.toFixed(2)}
            </span>
            <span className="text-xs text-slate-400 font-mono">cores</span>
          </div>
          <span className="text-[10px] text-slate-400 block mt-1">
            Baseline: {prediction.baselineCpuCores.toFixed(2)} cores
          </span>
        </div>

        {/* Metric 2: Memory Demand */}
        <div className="bg-[#0E1526] border border-[#1F2E45] p-3 rounded-lg">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span className="flex items-center gap-1">
              <HardDrive className="w-3.5 h-3.5 text-purple-400" /> Est. Memory
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold font-mono text-white">
              {prediction.estimatedMemoryDemandMiB.toFixed(0)}
            </span>
            <span className="text-xs text-slate-400 font-mono">MiB</span>
          </div>
          <span className="text-[10px] text-slate-400 block mt-1">
            Baseline: {prediction.baselineMemoryMiB.toFixed(0)} MiB
          </span>
        </div>

        {/* Metric 3: Replicas Required */}
        <div className="bg-[#0E1526] border border-[#1F2E45] p-3 rounded-lg">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span className="flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-blue-400" /> Req. Replicas
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold font-mono text-white">
              {prediction.estimatedReplicasRequired}
            </span>
            <span className="text-xs text-slate-400 font-mono">pods</span>
          </div>
          <span className="text-[10px] text-slate-400 block mt-1">
            Baseline: {prediction.baselineReplicas} pods
          </span>
        </div>

        {/* Metric 4: Capacity Utilization */}
        <div className="bg-[#0E1526] border border-[#1F2E45] p-3 rounded-lg">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Cluster Headroom</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className={`text-xl font-bold font-mono ${
              prediction.capacityUtilizationPercent > 90 
                ? 'text-rose-400' 
                : prediction.capacityUtilizationPercent > 75 
                ? 'text-amber-400' 
                : 'text-emerald-400'
            }`}>
              {prediction.capacityUtilizationPercent.toFixed(0)}%
            </span>
            <span className="text-xs text-slate-400 font-mono">utilized</span>
          </div>
          <span className="text-[10px] text-slate-400 block mt-1">
            {100 - prediction.capacityUtilizationPercent > 0 
              ? `${(100 - prediction.capacityUtilizationPercent).toFixed(0)}% safe reserve`
              : 'Overcapacity risk'}
          </span>
        </div>
      </div>

      {/* Comparison Chart: Baseline vs Predicted */}
      <div className="bg-[#0E1526] border border-[#1F2E45] rounded-lg p-4">
        <h3 className="text-xs font-semibold text-slate-300 mb-3 flex items-center justify-between">
          <span>Resource Dimension Comparison: Baseline vs. Predicted</span>
          <span className="text-[10px] font-normal text-slate-400 font-mono">Normalized Units</span>
        </h3>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart 
              data={prediction.chartData}
              margin={{ top: 10, right: 20, left: -10, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1F2E45" vertical={false} />
              <XAxis dataKey="metric" stroke="#64748B" fontSize={11} tickLine={false} />
              <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: '#0F172A', 
                  borderColor: '#1E293B', 
                  borderRadius: '0.375rem',
                  fontSize: '12px',
                  color: '#F8FAFC' 
                }} 
              />
              <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
              <Bar dataKey="baseline" name="Baseline Value" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="predicted" name="Predicted Demand" fill="#F59E0B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Risk explanation & Bottlenecks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Risk Assessment & Bottlenecks */}
        <div className="bg-[#0E1526] border border-[#1F2E45] rounded-lg p-3.5 space-y-2">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            Risk & Capacity Bottlenecks
          </span>
          <p className="text-xs text-slate-300 leading-relaxed">
            {prediction.riskExplanation}
          </p>
          <div className="mt-2 space-y-1.5">
            {prediction.potentialBottlenecks.map((bottleneck, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-amber-300 bg-amber-950/20 px-2.5 py-1.5 rounded border border-amber-600/30">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 flex-shrink-0" />
                <span>{bottleneck}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Model Assumptions & Limitations */}
        <div className="bg-[#0E1526] border border-[#1F2E45] rounded-lg p-3.5 space-y-2">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-blue-400" />
            Simulation Model Assumptions
          </span>
          <ul className="text-xs text-slate-400 space-y-1.5 list-disc pl-4 leading-relaxed">
            {prediction.modelAssumptions.map((assumption, i) => (
              <li key={i}>{assumption}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
