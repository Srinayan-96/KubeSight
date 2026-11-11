import React from 'react';
import {
  LayoutDashboard,
  GitBranch,
  FlaskConical,
  BarChart2,
  Clock,
  Settings,
  Box,
} from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isBackendConnected: boolean;
  isLiveCluster: boolean;
  clusterContext: string;
}

const NAV_ITEMS = [
  { id: 'overview',      label: 'Overview',      icon: LayoutDashboard },
  { id: 'digital-twin', label: 'Digital Twin',  icon: GitBranch },
  { id: 'experiments',  label: 'Experiments',   icon: FlaskConical },
  { id: 'observability',label: 'Observability', icon: BarChart2 },
  { id: 'history',      label: 'History',       icon: Clock },
  { id: 'settings',     label: 'Settings',      icon: Settings },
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
      className="flex flex-col flex-shrink-0 h-screen"
      style={{
        width: 220,
        background: '#111111',
        borderRight: '1px solid #1f1f1f',
      }}
    >
      {/* Logo */}
      <div
        className="flex items-center gap-2.5 px-4 py-4"
        style={{ borderBottom: '1px solid #1f1f1f' }}
      >
        <div
          className="w-7 h-7 rounded flex items-center justify-center flex-shrink-0"
          style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
        >
          <Box className="w-4 h-4" style={{ color: '#4f86c6' }} />
        </div>
        <div>
          <div className="text-xs font-semibold tracking-wide" style={{ color: '#f0f0f0' }}>
            KubeSight
          </div>
          <div className="text-[10px] font-mono" style={{ color: '#4d4d4d' }}>
            v0.2.0
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-2 overflow-y-auto">
        <div
          className="px-4 pt-2 pb-1.5 text-[10px] uppercase tracking-widest"
          style={{ color: '#4d4d4d' }}
        >
          Navigation
        </div>
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors"
              style={{
                background: isActive ? '#1a1a1a' : 'transparent',
                borderLeft: isActive ? '2px solid #4f86c6' : '2px solid transparent',
                color: isActive ? '#f0f0f0' : '#8c8c8c',
              }}
              onMouseEnter={(e) => {
                if (!isActive) {
                  (e.currentTarget as HTMLButtonElement).style.background = '#161616';
                  (e.currentTarget as HTMLButtonElement).style.color = '#c0c0c0';
                }
              }}
              onMouseLeave={(e) => {
                if (!isActive) {
                  (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                  (e.currentTarget as HTMLButtonElement).style.color = '#8c8c8c';
                }
              }}
            >
              <Icon className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="text-xs font-medium">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Status Section */}
      <div
        className="px-4 py-4 space-y-2"
        style={{ borderTop: '1px solid #1f1f1f' }}
      >
        <div
          className="text-[10px] uppercase tracking-widest mb-2"
          style={{ color: '#4d4d4d' }}
        >
          Status
        </div>

        {/* Backend */}
        <div className="flex items-center gap-2">
          <span
            className="w-1.5 h-1.5 rounded-full flex-shrink-0"
            style={{ background: isBackendConnected ? '#3d9970' : '#c0864a' }}
          />
          <span className="text-[11px]" style={{ color: '#8c8c8c' }}>
            {isBackendConnected ? 'API Connected' : 'Standalone Mode'}
          </span>
        </div>

        {/* Cluster */}
        <div className="flex items-center gap-2">
          <span
            className="w-1.5 h-1.5 rounded-full flex-shrink-0"
            style={{ background: isLiveCluster ? '#3d9970' : '#4d4d4d' }}
          />
          <span
            className="text-[11px] font-mono truncate"
            style={{ color: '#8c8c8c' }}
            title={clusterContext}
          >
            {isLiveCluster ? clusterContext || 'live-cluster' : 'demo-data'}
          </span>
        </div>

        {/* Namespace pill */}
        <div
          className="mt-1 text-[10px] font-mono px-2 py-1 rounded"
          style={{
            background: '#1a1a1a',
            border: '1px solid #262626',
            color: '#4d4d4d',
          }}
        >
          ns: kubesight-lab
        </div>
      </div>
    </aside>
  );
};
