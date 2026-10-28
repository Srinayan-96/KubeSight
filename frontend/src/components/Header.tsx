import React from 'react';
import { 
  Network, 
  Layers, 
  Activity, 
  FlaskConical, 
  History, 
  Settings,
  LineChart
} from 'lucide-react';

interface HeaderProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isLiveCluster: boolean;
  isBackendConnected: boolean;
  clusterContext: string;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  isLiveCluster,
  isBackendConnected,
  clusterContext
}) => {
  const navItems = [
    { id: 'overview', label: 'Overview', icon: Layers },
    { id: 'digital-twin', label: 'Digital Twin', icon: Activity },
    { id: 'experiments', label: 'Experiments', icon: FlaskConical },
    { id: 'observability', label: 'Observability', icon: LineChart },
    { id: 'history', label: 'Experiment History', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <header className="border-b border-[#1F2E45] bg-[#0E1526]/90 backdrop-blur-md sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand Identity - Clean logo with no subtitle description */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 shadow-sm shadow-blue-500/20">
              <Network className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold tracking-tight text-white font-mono">KubeSight</span>
              <span className="text-[10px] uppercase font-semibold tracking-wider px-1.5 py-0.5 rounded bg-blue-900/40 border border-blue-500/30 text-blue-300">
                v0.2.0
              </span>
            </div>
          </div>

          {/* Nav links - Pure in-app tabs, no blind external popup */}
          <nav className="hidden md:flex items-center space-x-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                      : 'text-slate-300 hover:text-white hover:bg-[#162238]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Connection Status Badge */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#2D3F5D] bg-[#111827] text-xs">
              <span className={`w-2 h-2 rounded-full ${
                isLiveCluster 
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]' 
                  : isBackendConnected
                  ? 'bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.6)] animate-pulse'
                  : 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.5)]'
              }`} />
              <span className="text-slate-300 font-medium">
                {isLiveCluster 
                  ? 'Live Cluster' 
                  : isBackendConnected 
                  ? 'Backend Connected (FastAPI)' 
                  : 'Demo Mode (Standalone)'}
              </span>
              <span className="text-[10px] font-mono text-slate-400 border-l border-slate-700 pl-1.5">
                {clusterContext}
              </span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
