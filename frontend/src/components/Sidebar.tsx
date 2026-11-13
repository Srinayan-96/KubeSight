import React from 'react';
import {
  LayoutDashboard,
  Sliders,
  BarChart2,
  History as HistoryIcon,
  Settings as SettingsIcon,
  ShieldCheck,
  Server,
  Box,
  FileCode,
} from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isBackendConnected: boolean;
  isLiveCluster: boolean;
  clusterContext: string;
}

const NAV_ITEMS = [
  { id: 'overview',       label: 'Dashboard',          icon: LayoutDashboard },
  { id: 'pods',           label: 'Live K8s Pods',      icon: Box },
  { id: 'digital-twin',  label: 'What-If Simulator',  icon: Sliders },
  { id: 'comparison',    label: 'Resilience Audit',   icon: ShieldCheck },
  { id: 'custom',        label: 'Test Custom YAML',   icon: FileCode },
  { id: 'observability', label: 'Telemetry',          icon: BarChart2 },
  { id: 'history',       label: 'Model Accuracy',     icon: HistoryIcon },
  { id: 'settings',      label: 'Settings',           icon: SettingsIcon },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isBackendConnected,
}) => {
  return (
    <aside
      className="flex flex-col flex-shrink-0 h-screen select-none z-20"
      style={{
        width: 230,
        background: '#0e1118',
        borderRight: '1px solid #1a202c',
      }}
    >
      {/* Brand Header */}
      <div className="flex items-center gap-3 px-5 py-4 border-b border-[#1a202c]">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-blue-600 text-white font-bold text-sm shadow-sm">
          <Server className="w-4 h-4" />
        </div>
        <div>
          <div className="text-sm font-semibold tracking-tight text-white flex items-center gap-1.5">
            KubeSight
            <span className="text-[10px] font-mono font-medium px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700">
              k8s
            </span>
          </div>
          <div className="text-[11px] text-slate-400">
            Cluster Reliability Twin
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
        <div className="px-3 pb-2 text-[10px] uppercase font-semibold tracking-wider text-slate-500">
          Workspaces
        </div>
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors duration-100 ${
                isActive
                  ? 'bg-blue-600/15 text-blue-400 font-medium border border-blue-500/25'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              <Icon
                className={`w-4 h-4 transition-colors ${
                  isActive ? 'text-blue-400' : 'text-slate-400'
                }`}
              />
              <span className="text-xs">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Cluster Status Footer */}
      <div className="p-3 border-t border-[#1a202c]">
        <div className="p-3 rounded-lg bg-[#131722] border border-[#1e2536] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-400">Control Plane</span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              minikube Live
            </span>
          </div>
          <div className="text-[10px] text-slate-400 font-mono truncate">
            {isBackendConnected ? 'FastAPI Gateway (:8000)' : 'Offline'}
          </div>
        </div>
      </div>
    </aside>
  );
};
