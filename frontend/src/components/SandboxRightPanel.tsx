/**
 * SandboxRightPanel — Persistent right-side panel visible during Steps 3–6.
 *
 * Tab A: "Live Pods" — real-time pod/resource display driven by the
 *   WS /api/v1/ws/sandbox/{namespace}/pods WebSocket.
 *   Pods are rendered as cards. Phase changes animate (Pending → Running,
 *   Terminating → new pod appearing). Reconnects automatically on drop.
 *
 * Tab B: "Terminal" — read-only log stream driven by
 *   WS /api/v1/ws/sandbox/{namespace}/logs WebSocket.
 *   Renders kubectl events and pod log lines. Reconnects automatically.
 *
 * Both connections are closed when the namespace prop is set to null
 * (sandbox destroyed) or when the component unmounts.
 */
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Box, Terminal, RefreshCw, Wifi, WifiOff,
  CheckCircle2, AlertTriangle, Loader2, X,
  Cpu, HardDrive, Activity, ExternalLink,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';

// ─── Types ───────────────────────────────────────────────────────────────────

interface PodRecord {
  name: string;
  namespace: string;
  phase: string;
  ready: boolean;
  restarts: number;
  terminated_reason: string | null;
  exit_code: number | null;
  ip: string;
  node: string;
}

interface PodMetric {
  pod: string;
  cpu_millicores: number;
  memory_mib: number;
}

interface ResourceUsage {
  total_cpu_m: number;
  total_mem_mib: number;
  pod_metrics: PodMetric[];
}

interface PodsMessage {
  type: 'pods' | 'closed' | 'error';
  namespace: string;
  pods?: PodRecord[];
  resources?: ResourceUsage;
  timestamp?: string;
  reason?: string;
  message?: string;
}

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

interface HealthData {
  overall_health: string;
  pods: { total: number; ready: number; running: string[]; pending: string[]; crashed: string[] };
  resources: {
    cpu_millicores: number | null;
    memory_mib: number | null;
    restarts_total: number | null;
    pods_ready: number | null;
    source: string;
  };
  services: { name: string; type: string; ports: { port: number; target_port: any }[] }[];
  observability: {
    prometheus: { connected: boolean; url: string; scrape_job: string; note: string };
    grafana: { url: string; dashboard_url: string; connected: boolean; note: string };
  };
}

interface Props {
  namespace: string | null;
  /** Called when user dismisses the panel manually */
  onClose?: () => void;
}

// ─── WebSocket URL helper ─────────────────────────────────────────────────────

function wsUrl(path: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  // In dev mode the backend runs on :8000, frontend on :5173
  const host = window.location.port === '5173' ? '127.0.0.1:8000' : window.location.host;
  return `${protocol}//${host}${path}`;
}

// ─── Custom hook: managed WebSocket with auto-reconnect ───────────────────────

function useWebSocket(
  url: string | null,
  onMessage: (data: string) => void,
  onStatusChange: (s: ConnectionStatus) => void,
) {
  const wsRef        = useRef<WebSocket | null>(null);
  const retryRef     = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef   = useRef(true);
  const retryCount   = useRef(0);
  const MAX_RETRIES  = 8;
  const BASE_DELAY   = 1500; // ms

  const connect = useCallback(() => {
    if (!url || !mountedRef.current) return;

    onStatusChange('connecting');

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      retryCount.current = 0;
      if (mountedRef.current) onStatusChange('connected');
    };

    ws.onmessage = (ev) => {
      if (mountedRef.current) onMessage(ev.data);
    };

    ws.onerror = () => {
      if (mountedRef.current) onStatusChange('error');
    };

    ws.onclose = (ev) => {
      wsRef.current = null;
      if (!mountedRef.current) return;

      // 1000 = normal close (server closed intentionally)
      if (ev.code === 1000) {
        onStatusChange('disconnected');
        return;
      }

      retryCount.current += 1;
      if (retryCount.current > MAX_RETRIES) {
        onStatusChange('disconnected');
        return;
      }

      // Exponential back-off: 1.5s, 3s, 6s … capped at 30s
      const delay = Math.min(BASE_DELAY * Math.pow(2, retryCount.current - 1), 30_000);
      onStatusChange('connecting');
      retryRef.current = setTimeout(connect, delay);
    };
  }, [url, onMessage, onStatusChange]);

  useEffect(() => {
    mountedRef.current = true;
    connect();
    return () => {
      mountedRef.current = false;
      if (retryRef.current) clearTimeout(retryRef.current);
      wsRef.current?.close(1000, 'component unmounted');
    };
  }, [connect]);

  const manualReconnect = useCallback(() => {
    retryCount.current = 0;
    wsRef.current?.close(1000, 'manual reconnect');
    connect();
  }, [connect]);

  return { manualReconnect };
}

// ─── Main Component ───────────────────────────────────────────────────────────

export const SandboxRightPanel: React.FC<Props> = ({ namespace, onClose }) => {
  const [activeTab, setActiveTab] = useState<'pods' | 'terminal' | 'health'>('pods');

  // ── Pods tab state
  const [pods, setPods]           = useState<PodRecord[]>([]);
  const [resources, setResources] = useState<ResourceUsage | null>(null);
  const [podTimestamp, setPodTimestamp] = useState<string>('');
  const [podsStatus, setPodsStatus]     = useState<ConnectionStatus>('disconnected');

  // ── Terminal tab state
  const [logLines, setLogLines]       = useState<string[]>([]);
  const [logsStatus, setLogsStatus]   = useState<ConnectionStatus>('disconnected');
  const terminalRef = useRef<HTMLDivElement>(null);

  // ── Health tab state
  const [healthData, setHealthData]   = useState<HealthData | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  // ── Pod WebSocket ──────────────────────────────────────────────────────────
  const podUrl = namespace
    ? wsUrl(`/api/v1/ws/sandbox/${namespace}/pods`)
    : null;

  const handlePodMessage = useCallback((raw: string) => {
    try {
      const msg: PodsMessage = JSON.parse(raw);
      if (msg.type === 'pods') {
        setPods(msg.pods ?? []);
        setResources(msg.resources ?? null);
        if (msg.timestamp) setPodTimestamp(msg.timestamp);
      } else if (msg.type === 'closed') {
        setPodsStatus('disconnected');
      }
    } catch {
      /* ignore malformed frame */
    }
  }, []);

  const { manualReconnect: reconnectPods } = useWebSocket(podUrl, handlePodMessage, setPodsStatus);

  // ── Log WebSocket ──────────────────────────────────────────────────────────
  const logUrl = namespace
    ? wsUrl(`/api/v1/ws/sandbox/${namespace}/logs`)
    : null;

  const handleLogMessage = useCallback((line: string) => {
    // Filter out the heartbeat dots to reduce noise
    if (line === '[SYSTEM] ·') return;
    setLogLines((prev) => {
      const next = [...prev, line];
      return next.length > 500 ? next.slice(-500) : next; // keep last 500 lines
    });
  }, []);

  const { manualReconnect: reconnectLogs } = useWebSocket(logUrl, handleLogMessage, setLogsStatus);

  // Auto-scroll terminal to bottom on new lines
  useEffect(() => {
    if (activeTab === 'terminal' && terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [logLines, activeTab]);

  // Reset state when namespace changes
  useEffect(() => {
    setPods([]);
    setResources(null);
    setLogLines([]);
    setPodTimestamp('');
    setHealthData(null);
    setHealthError(null);
  }, [namespace]);

  // Periodically fetch health data (every 5s) when health tab is active or sandbox exists
  useEffect(() => {
    if (!namespace) return;
    let cancelled = false;

    const fetch = () => {
      apiClient.getSandboxHealth(namespace)
        .then((data) => { if (!cancelled) { setHealthData(data); setHealthError(null); } })
        .catch((err) => { if (!cancelled) setHealthError(err.message); });
    };

    fetch(); // immediate
    const id = setInterval(fetch, 5000);
    return () => { cancelled = true; clearInterval(id); };
  }, [namespace]);

  // ── Render ─────────────────────────────────────────────────────────────────
  if (!namespace) return null;

  return (
    <div className="flex flex-col h-full bg-[#0d1017] border-l border-[#1a202c] overflow-hidden">

      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#1a202c] flex-shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono text-slate-400">sandbox:</span>
          <span className="text-[11px] font-mono font-semibold text-blue-400 truncate max-w-[140px]" title={namespace}>
            {namespace}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {/* Reconnect button */}
          <button
            onClick={() => { reconnectPods(); reconnectLogs(); }}
            className="p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-slate-300"
            title="Reconnect WebSockets"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-slate-300"
              title="Close panel"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#1a202c] flex-shrink-0">
        <TabButton
          label="Live Pods"
          icon={<Box className="w-3 h-3" />}
          active={activeTab === 'pods'}
          status={podsStatus}
          onClick={() => setActiveTab('pods')}
        />
        <TabButton
          label="Terminal"
          icon={<Terminal className="w-3 h-3" />}
          active={activeTab === 'terminal'}
          status={logsStatus}
          onClick={() => setActiveTab('terminal')}
        />
        <TabButton
          label="Health"
          icon={<Activity className="w-3 h-3" />}
          active={activeTab === 'health'}
          status={healthData ? 'connected' : 'disconnected'}
          onClick={() => setActiveTab('health')}
        />
      </div>

      {/* ── Pods Tab ── */}
      {activeTab === 'pods' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">

          {/* Connection status bar */}
          <StatusBar status={podsStatus} label="Pod stream" timestamp={podTimestamp} />

          {/* Resource summary */}
          {resources && (resources.total_cpu_m > 0 || resources.total_mem_mib > 0) && (
            <div className="p-2.5 rounded bg-[#141722] border border-[#1e2433] grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="flex items-center gap-1.5">
                <Cpu className="w-3 h-3 text-blue-400" />
                <span className="text-slate-400">CPU</span>
                <span className="text-white font-semibold ml-auto">{resources.total_cpu_m}m</span>
              </div>
              <div className="flex items-center gap-1.5">
                <HardDrive className="w-3 h-3 text-indigo-400" />
                <span className="text-slate-400">Mem</span>
                <span className="text-white font-semibold ml-auto">{resources.total_mem_mib} MiB</span>
              </div>
            </div>
          )}

          {/* Pod cards */}
          {pods.length === 0 && podsStatus === 'connected' && (
            <p className="text-xs text-slate-500 text-center py-4">
              No pods yet — they may still be scheduling…
            </p>
          )}
          {pods.length === 0 && podsStatus !== 'connected' && podsStatus !== 'connecting' && (
            <p className="text-xs text-slate-500 text-center py-4">
              Waiting for sandbox to be created…
            </p>
          )}

          {pods.map((pod) => (
            <LivePodCard
              key={pod.name}
              pod={pod}
              metric={resources?.pod_metrics.find((m) => m.pod === pod.name) ?? null}
            />
          ))}

          {/* Summary */}
          {pods.length > 0 && (
            <div className="text-[10px] text-slate-500 font-mono text-right">
              {pods.filter((p) => p.ready).length}/{pods.length} ready
            </div>
          )}
        </div>
      )}

      {/* ── Terminal Tab ── */}
      {activeTab === 'terminal' && (
        <div className="flex flex-col flex-1 overflow-hidden">
          <StatusBar status={logsStatus} label="Log stream" compact />

          {/* Terminal body */}
          <div
            ref={terminalRef}
            className="flex-1 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed space-y-0.5 bg-[#080a0f]"
          >
            {logLines.length === 0 && (
              <span className="text-slate-600">Waiting for log output…</span>
            )}
            {logLines.map((line, i) => (
              <TerminalLine key={i} line={line} />
            ))}
          </div>

          {/* Clear button */}
          <div className="px-3 py-1.5 border-t border-[#1a202c] flex items-center justify-between flex-shrink-0">
            <span className="text-[10px] text-slate-600 font-mono">read-only · {logLines.length} lines</span>
            <button
              onClick={() => setLogLines([])}
              className="text-[10px] text-slate-500 hover:text-slate-300 font-mono"
            >
              clear
            </button>
          </div>
        </div>
      )}

      {/* ── Health Tab ── */}
      {activeTab === 'health' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {healthError && (
            <div className="p-2 rounded bg-rose-950/30 border border-rose-500/30 text-rose-300 text-[11px] font-mono">
              {healthError}
            </div>
          )}
          {!healthData && !healthError && (
            <div className="flex items-center gap-2 text-xs text-slate-500 py-4">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Loading health data…
            </div>
          )}
          {healthData && (
            <>
              {/* Overall health */}
              <div className={`p-2.5 rounded border text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 ${
                healthData.overall_health === 'healthy'  ? 'bg-emerald-950/20 border-emerald-500/20 text-emerald-300' :
                healthData.overall_health === 'degraded' ? 'bg-amber-950/20   border-amber-500/20   text-amber-300'   :
                healthData.overall_health === 'critical' ? 'bg-rose-950/20    border-rose-500/20    text-rose-300'    :
                                                           'bg-slate-900      border-slate-700      text-slate-400'
              }`}>
                {healthData.overall_health === 'healthy'
                  ? <CheckCircle2 className="w-3.5 h-3.5" />
                  : <AlertTriangle className="w-3.5 h-3.5" />}
                {healthData.overall_health.toUpperCase()}
              </div>

              {/* Pod counts */}
              <div className="p-2.5 rounded bg-[#141722] border border-[#1e2433] space-y-1.5 text-[11px] font-mono">
                <div className="text-slate-500 text-[10px] uppercase font-semibold mb-1">Pods</div>
                <div className="flex justify-between"><span className="text-slate-400">Total</span><span className="text-white">{healthData.pods.total}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Ready</span><span className="text-emerald-400">{healthData.pods.ready}</span></div>
                {healthData.pods.crashed.length > 0 && (
                  <div className="flex justify-between"><span className="text-slate-400">Crashed</span><span className="text-rose-400">{healthData.pods.crashed.length}</span></div>
                )}
                {healthData.pods.pending.length > 0 && (
                  <div className="flex justify-between"><span className="text-slate-400">Pending</span><span className="text-amber-400">{healthData.pods.pending.length}</span></div>
                )}
              </div>

              {/* Resource metrics */}
              <div className="p-2.5 rounded bg-[#141722] border border-[#1e2433] space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-500 text-[10px] uppercase font-semibold">Resources</span>
                  <span className="text-[9px] text-slate-600 uppercase font-mono">{healthData.resources.source}</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="flex items-center gap-1 text-slate-400"><Cpu className="w-3 h-3" />CPU</span>
                  <span className="text-white">{healthData.resources.cpu_millicores != null ? `${healthData.resources.cpu_millicores}m` : '—'}</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="flex items-center gap-1 text-slate-400"><HardDrive className="w-3 h-3" />Memory</span>
                  <span className="text-white">{healthData.resources.memory_mib != null ? `${healthData.resources.memory_mib} MiB` : '—'}</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-slate-400">Restarts</span>
                  <span className={healthData.resources.restarts_total ? 'text-amber-400' : 'text-white'}>
                    {healthData.resources.restarts_total ?? '—'}
                  </span>
                </div>
              </div>

              {/* Services */}
              {healthData.services.length > 0 && (
                <div className="p-2.5 rounded bg-[#141722] border border-[#1e2433] space-y-1 text-[11px] font-mono">
                  <div className="text-slate-500 text-[10px] uppercase font-semibold mb-1">Services</div>
                  {healthData.services.map((svc) => (
                    <div key={svc.name} className="flex justify-between">
                      <span className="text-blue-300 truncate">{svc.name}</span>
                      <span className="text-slate-500 text-[10px]">{svc.type}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Prometheus */}
              <div className="p-2.5 rounded bg-[#141722] border border-[#1e2433] space-y-1.5 text-[11px]">
                <div className="text-slate-500 text-[10px] uppercase font-semibold mb-1">Prometheus</div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-mono text-[10px] truncate">{healthData.observability.prometheus.url}</span>
                  <span className={`text-[10px] font-semibold flex-shrink-0 ml-2 ${healthData.observability.prometheus.connected ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {healthData.observability.prometheus.connected ? '● Online' : '○ Offline'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-600 leading-relaxed">
                  {healthData.observability.prometheus.note}
                </p>
              </div>

              {/* Grafana */}
              <div className="p-2.5 rounded bg-[#141722] border border-[#1e2433] space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-500 text-[10px] uppercase font-semibold">Grafana</span>
                  <span className={`text-[10px] font-semibold ${healthData.observability.grafana.connected ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {healthData.observability.grafana.connected ? '● Online' : '○ Offline'}
                  </span>
                </div>
                <a
                  href={healthData.observability.grafana.dashboard_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 text-blue-400 hover:text-blue-300 text-[11px] font-mono transition-colors"
                >
                  <ExternalLink className="w-3 h-3 flex-shrink-0" />
                  Open sandbox dashboard ↗
                </a>
                <p className="text-[10px] text-slate-600 leading-relaxed">
                  {healthData.observability.grafana.note}
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

// ─── Sub-components ───────────────────────────────────────────────────────────

const TabButton: React.FC<{
  label: string;
  icon: React.ReactNode;
  active: boolean;
  status: ConnectionStatus;
  onClick: () => void;
}> = ({ label, icon, active, status, onClick }) => {
  const dotColor =
    status === 'connected'    ? 'bg-emerald-400' :
    status === 'connecting'   ? 'bg-amber-400 animate-pulse' :
    status === 'error'        ? 'bg-rose-400' :
                                'bg-slate-600';
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-2 text-[11px] font-medium border-b-2 transition-colors ${
        active
          ? 'border-blue-500 text-blue-300'
          : 'border-transparent text-slate-500 hover:text-slate-300'
      }`}
    >
      {icon}
      {label}
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotColor}`} />
    </button>
  );
};

const StatusBar: React.FC<{
  status: ConnectionStatus;
  label: string;
  timestamp?: string;
  compact?: boolean;
}> = ({ status, label, timestamp, compact }) => {
  const icon =
    status === 'connected'  ? <Wifi className="w-3 h-3 text-emerald-400" /> :
    status === 'connecting' ? <Loader2 className="w-3 h-3 text-amber-400 animate-spin" /> :
    status === 'error'      ? <WifiOff className="w-3 h-3 text-rose-400" /> :
                              <WifiOff className="w-3 h-3 text-slate-600" />;

  const text =
    status === 'connected'  ? 'Live'          :
    status === 'connecting' ? 'Reconnecting…' :
    status === 'error'      ? 'Error'          :
                              'Disconnected';

  if (compact) {
    return (
      <div className="flex items-center gap-1.5 px-3 py-1 border-b border-[#1a202c] text-[10px] text-slate-500 font-mono flex-shrink-0">
        {icon}
        <span>{label}: {text}</span>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between text-[10px] font-mono">
      <span className="flex items-center gap-1.5 text-slate-500">
        {icon} {label}: <span className={status === 'connected' ? 'text-emerald-400' : 'text-slate-500'}>{text}</span>
      </span>
      {timestamp && <span className="text-slate-600">{timestamp}</span>}
    </div>
  );
};

const LivePodCard: React.FC<{ pod: PodRecord; metric: PodMetric | null }> = ({ pod, metric }) => {
  const isTerminating = pod.phase === 'Terminating';
  const isCrashing    = ['CrashLoopBackOff', 'OOMKilled', 'Error'].includes(pod.phase);
  const isPending     = pod.phase === 'Pending';
  const isRunning     = pod.ready && pod.phase === 'Running';

  const borderColor =
    isTerminating ? 'border-amber-500/50' :
    isCrashing    ? 'border-rose-500/50'  :
    isPending     ? 'border-slate-600/50' :
    isRunning     ? 'border-emerald-500/30' :
                    'border-[#1e2433]';

  const bgColor =
    isTerminating ? 'bg-amber-950/15' :
    isCrashing    ? 'bg-rose-950/15'  :
    isPending     ? 'bg-[#141722]'    :
                    'bg-[#141722]';

  const phaseDot =
    isTerminating ? 'bg-amber-400 animate-ping' :
    isCrashing    ? 'bg-rose-400 animate-ping'  :
    isPending     ? 'bg-slate-500 animate-pulse' :
    isRunning     ? 'bg-emerald-400'             :
                    'bg-slate-500';

  return (
    <div className={`p-2.5 rounded border transition-all duration-300 ${bgColor} ${borderColor}`}>
      {/* Pod name + phase */}
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${phaseDot}`} />
          <span className="text-[11px] font-mono text-white truncate" title={pod.name}>
            {pod.name}
          </span>
        </div>
        <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded flex-shrink-0 ml-1 ${
          isRunning     ? 'bg-emerald-500/20 text-emerald-300' :
          isTerminating ? 'bg-amber-500/20   text-amber-300'   :
          isCrashing    ? 'bg-rose-500/20    text-rose-300'    :
                          'bg-slate-800      text-slate-400'
        }`}>
          {pod.phase}
        </span>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-x-3 text-[10px] font-mono text-slate-400">
        <span>IP: <span className="text-slate-300">{pod.ip}</span></span>
        <span className={pod.restarts > 0 ? 'text-amber-400 font-semibold' : ''}>
          ↻ {pod.restarts}
        </span>
        {metric && (
          <>
            <span>CPU: <span className="text-slate-300">{metric.cpu_millicores}m</span></span>
            <span>Mem: <span className="text-slate-300">{metric.memory_mib} MiB</span></span>
          </>
        )}
      </div>

      {/* OOMKill / terminated reason */}
      {pod.terminated_reason && (
        <div className="mt-1 text-[10px] text-rose-400 font-mono font-semibold">
          ⚠ {pod.terminated_reason} (exit {pod.exit_code})
        </div>
      )}
    </div>
  );
};

/** Colorize terminal lines by prefix */
const TerminalLine: React.FC<{ line: string }> = ({ line }) => {
  const color =
    line.startsWith('[EVENTS]')      ? 'text-blue-300'   :
    line.startsWith('[LOG:')         ? 'text-slate-300'  :
    line.startsWith('[SYSTEM]')      ? 'text-slate-500 italic' :
    line.includes('Error') || line.includes('error') || line.includes('FAIL') ? 'text-rose-400' :
    line.includes('Running') || line.includes('Ready') ? 'text-emerald-400' :
    line.includes('Pending')         ? 'text-amber-400'  :
    line.includes('Terminating')     ? 'text-amber-300'  :
    'text-slate-400';

  return <div className={`whitespace-pre-wrap break-all ${color}`}>{line}</div>;
};
