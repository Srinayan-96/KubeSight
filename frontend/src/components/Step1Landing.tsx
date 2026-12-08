/**
 * Step 1 — Enter Platform.
 * Landing screen with a proper visual design.
 */
import React from 'react';
import {
  Server, Zap, ArrowRight, CheckCircle, AlertTriangle,
  Shield, Activity, GitBranch, BarChart2,
} from 'lucide-react';

interface Step1LandingProps {
  isBackendConnected: boolean | null;
  onStart: () => void;
}

const FLOW_STEPS = [
  { icon: GitBranch,  label: 'Paste YAML',          desc: 'Any K8s manifest'           },
  { icon: Shield,     label: 'Validate & Deploy',    desc: 'Real isolated sandbox'      },
  { icon: Zap,        label: 'Resilience Tests',     desc: 'Traffic spike + pod kill'   },
  { icon: Activity,   label: 'What-If Simulator',    desc: 'Seeded from measurements'   },
  { icon: BarChart2,  label: 'Recommendations',      desc: 'Evidence-backed, exportable' },
];

const CAPABILITY_TILES = [
  {
    color: 'blue',
    title: 'Real Sandbox Isolation',
    body: 'Every run gets a fresh ephemeral namespace (sandbox-xxxxxx) on Minikube. Nothing shares resources with another test.',
  },
  {
    color: 'teal',
    title: 'Genuine Load & Chaos',
    body: 'Uses williamyeh/hey as an in-cluster Job for traffic tests and kubectl delete for pod-kill chaos — no simulated delays.',
  },
  {
    color: 'amber',
    title: 'Live Pod Visualization',
    body: 'WebSocket stream shows every pod phase change in real time — including HPA scale-out events during a traffic spike.',
  },
  {
    color: 'purple',
    title: 'Prometheus + Grafana',
    body: 'Per-sandbox metrics are exposed via /metrics, scraped by Prometheus, and shown on a provisioned Grafana dashboard scoped to your namespace.',
  },
];

const colorMap: Record<string, string> = {
  blue:   'border-blue-500/20   bg-blue-500/5   text-blue-400',
  teal:   'border-teal-500/20   bg-teal-500/5   text-teal-400',
  amber:  'border-amber-500/20  bg-amber-500/5  text-amber-400',
  purple: 'border-purple-500/20 bg-purple-500/5 text-purple-400',
};

export const Step1Landing: React.FC<Step1LandingProps> = ({
  isBackendConnected,
  onStart,
}) => {
  const canStart = isBackendConnected === true;

  return (
    <div className="min-h-[80vh] flex flex-col items-center justify-center px-4 py-12 space-y-12">

      {/* ── Hero ── */}
      <div className="text-center space-y-5 max-w-2xl">
        {/* Logo */}
        <div className="flex justify-center mb-2">
          <div className="relative">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-blue-600/30 to-blue-800/30 border border-blue-500/30 flex items-center justify-center shadow-lg shadow-blue-500/10">
              <Server className="w-9 h-9 text-blue-400" />
            </div>
            {/* Live pulse ring */}
            <span className="absolute -top-1 -right-1 flex h-4 w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-50"></span>
              <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 items-center justify-center">
                <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
              </span>
            </span>
          </div>
        </div>

        <div>
          <h1 className="text-3xl font-bold text-white tracking-tight">
            KubeSight
          </h1>
          <p className="text-sm text-slate-400 mt-1 font-mono tracking-wide">
            Cluster Reliability Twin
          </p>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed max-w-lg mx-auto">
          Deploy any Kubernetes manifest into a real isolated sandbox, run genuine traffic spikes
          and pod-kill chaos tests, then get evidence-backed recommendations — without touching production.
        </p>
      </div>

      {/* ── 5-step flow strip ── */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {FLOW_STEPS.map(({ icon: Icon, label, desc }, idx) => (
          <React.Fragment key={label}>
            <div className="flex flex-col items-center gap-1 px-4 py-3 rounded-xl bg-[#141722] border border-[#1e2433] min-w-[100px] text-center">
              <Icon className="w-4 h-4 text-blue-400" />
              <span className="text-xs font-semibold text-white">{label}</span>
              <span className="text-[10px] text-slate-500">{desc}</span>
            </div>
            {idx < FLOW_STEPS.length - 1 && (
              <ArrowRight className="w-4 h-4 text-slate-700 flex-shrink-0 hidden sm:block" />
            )}
          </React.Fragment>
        ))}
      </div>

      {/* ── 4 capability tiles ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl">
        {CAPABILITY_TILES.map(({ color, title, body }) => (
          <div
            key={title}
            className={`p-4 rounded-xl border ${colorMap[color]} space-y-1.5`}
          >
            <div className="text-xs font-semibold">{title}</div>
            <p className="text-[11px] text-slate-400 leading-relaxed">{body}</p>
          </div>
        ))}
      </div>

      {/* ── Backend status card ── */}
      <div className="console-card p-4 w-full max-w-sm space-y-2">
        <div className="text-[10px] text-slate-500 uppercase font-semibold tracking-wider mb-3">
          Connection Status
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">FastAPI Backend</span>
          {isBackendConnected === null && (
            <span className="text-slate-500 font-mono animate-pulse">Checking…</span>
          )}
          {isBackendConnected === true && (
            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
              <CheckCircle className="w-3.5 h-3.5" />
              Online :8000
            </span>
          )}
          {isBackendConnected === false && (
            <span className="inline-flex items-center gap-1.5 text-rose-400 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              Offline
            </span>
          )}
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">Kubernetes</span>
          <span className="text-slate-500 font-mono">minikube</span>
        </div>
      </div>

      {/* ── Start button ── */}
      <div className="flex flex-col items-center gap-3">
        <button
          onClick={onStart}
          disabled={!canStart}
          className="group relative btn-console-primary px-10 py-3.5 text-sm font-semibold flex items-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-blue-500/20 hover:shadow-blue-500/30 transition-shadow"
          title={!canStart ? 'Waiting for backend connection…' : undefined}
        >
          <Zap className="w-4 h-4" />
          {isBackendConnected === null
            ? 'Connecting…'
            : canStart
            ? 'Start Testing'
            : 'Backend offline'}
          {canStart && (
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          )}
        </button>

        {!canStart && isBackendConnected === false && (
          <p className="text-[11px] text-slate-500 font-mono text-center">
            Start the backend:{' '}
            <code className="text-slate-300 bg-slate-900 px-1.5 py-0.5 rounded">
              cd backend && uvicorn app.main:app --reload
            </code>
          </p>
        )}
      </div>
    </div>
  );
};
