import React from 'react';
import {
  LayoutDashboard,
  Cpu,
  Sliders,
  BarChart2,
  History as HistoryIcon,
  Settings as SettingsIcon,
  Layers,
  Sparkles,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isBackendConnected: boolean;
  isLiveCluster: boolean;
  clusterContext: string;
}

const NAV_ITEMS = [
  { id: 'overview',       label: 'Dashboard',       icon: LayoutDashboard, badge: null },
  { id: 'digital-twin',  label: 'What-If Engine',  icon: Sliders,          badge: 'AI' },
  { id: 'comparison',    label: 'Resilience Test', icon: ShieldCheck,      badge: 'Live' },
  { id: 'observability', label: 'Observability',   icon: BarChart2,        badge: null },
  { id: 'history',       label: 'Model Accuracy',  icon: HistoryIcon,      badge: '96%' },
  { id: 'settings',      label: 'Settings',        icon: SettingsIcon,     badge: null },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isBackendConnected,
  isLiveCluster,
  clusterContext,
}) => {
  return (
    <aside
      className="flex flex-col flex-shrink-0 h-screen select-none z-20"
      style={{
        width: 240,
        background: '#090a10',
        borderRight: '1px solid rgba(255, 255, 255, 0.07)',
      }}
    >
      {/* Brand Header */}
      <div className="flex items-center gap-3 px-5 py-5 border-b border-white/[0.06]">
        <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-gradient-to-tr from-orange-600 to-amber-500 shadow-md shadow-orange-500/25">
          <Layers className="w-5 h-5 text-white" />
        </div>
        <div>
          <div className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
            KubeSight
            <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30">
              PRO
            </span>
          </div>
          <div className="text-[11px] text-slate-400 font-medium">
            Digital Twin Platform
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <div className="px-3 pb-2 text-[10px] uppercase font-semibold tracking-wider text-slate-500">
          Core Workspaces
        </div>
        {NAV_ITEMS.map(({ id, label, icon: Icon, badge }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-left transition-all duration-150 ${
                isActive
                  ? 'bg-gradient-to-r from-orange-500/15 to-transparent text-white font-medium border border-orange-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 transition-colors ${
                    isActive ? 'text-orange-400' : 'text-slate-400'
                  }`}
                />
                <span className="text-xs font-medium">{label}</span>
              </div>
              {badge && (
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    isActive
                      ? 'bg-orange-500 text-white'
                      : 'bg-white/[0.06] text-slate-400'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Cluster Status Footer Pill */}
      <div className="p-4 border-t border-white/[0.06]">
        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-400">Twin Engine</span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Active
            </span>
          </div>
          <div className="text-[10px] text-slate-400 font-mono truncate">
            {isBackendConnected ? 'FastAPI Gateway :8000' : 'Autonomous Twin'}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-orange-400 font-medium">
            <Sparkles className="w-3 h-3 text-orange-400" />
            <span>High-Fidelity Simulation</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
