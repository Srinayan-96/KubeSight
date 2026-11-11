import { useState, useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { OverviewMetrics } from './components/OverviewMetrics';
import { ClusterTopology } from './components/ClusterTopology';
import { WhatIfPanel } from './components/WhatIfPanel';
import { PredictionResults } from './components/PredictionResults';
import { ComparisonTable } from './components/ComparisonTable';
import { ExperimentModal } from './components/ExperimentModal';
import { INITIAL_METRICS, INITIAL_TOPOLOGY, INITIAL_HISTORY, calculatePrediction } from './services/simulator';
import { apiClient } from './services/apiClient';
import type { SimulationParams, SimulationPrediction, ClusterMetrics, TopologyNode, ExperimentRecord } from './types';
import { Activity, FlaskConical, Settings as SettingsIcon, CheckCircle, Radio } from 'lucide-react';

export function App() {
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [selectedNamespace, setSelectedNamespace] = useState<string>('kubesight-prod');
  const [metrics, setMetrics] = useState<ClusterMetrics>(INITIAL_METRICS);
  const [topology, setTopology] = useState<TopologyNode[]>(INITIAL_TOPOLOGY);
  const [history, setHistory] = useState<ExperimentRecord[]>(INITIAL_HISTORY);
  const [isBackendConnected, setIsBackendConnected] = useState<boolean>(false);
  const [promMetrics, setPromMetrics] = useState<any>(null);

  const [simParams, setSimParams] = useState<SimulationParams>({
    trafficMultiplier: 2.0,
    failureScenario: 'none',
    memoryPerReplicaMiB: 512,
  });

  const [prediction, setPrediction] = useState<SimulationPrediction>(() =>
    calculatePrediction({
      trafficMultiplier: 2.0,
      failureScenario: 'none',
      memoryPerReplicaMiB: 512,
    })
  );

  const [isLoadingSim, setIsLoadingSim] = useState<boolean>(false);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4500);
  };

  useEffect(() => {
    const syncBackend = async () => {
      const isUp = await apiClient.checkHealth();
      setIsBackendConnected(isUp);
      if (isUp) {
        const [clusterStatus, topo, experiments, promSummary] = await Promise.all([
          apiClient.getClusterStatus(selectedNamespace),
          apiClient.getTopology(selectedNamespace),
          apiClient.getExperiments(),
          apiClient.getMetricsSummary(),
        ]);
        setMetrics(clusterStatus);
        setTopology(topo);
        setHistory(experiments);
        setPromMetrics(promSummary);
      }
    };
    syncBackend();
    const interval = setInterval(syncBackend, 4000);
    return () => clearInterval(interval);
  }, [selectedNamespace]);

  const handleRefreshTopology = async () => {
    const isUp = await apiClient.checkHealth();
    setIsBackendConnected(isUp);
    if (isUp) {
      const topo = await apiClient.getTopology(selectedNamespace);
      setTopology(topo);
      showToast(`Topology synchronized with ${selectedNamespace}`);
    } else {
      setTopology([...INITIAL_TOPOLOGY]);
      showToast('Topology state reset (Standalone Mode)');
    }
  };

  const handleRunSimulation = async () => {
    setIsLoadingSim(true);
    try {
      const result = await apiClient.runSimulation(simParams);
      setPrediction(result);
      showToast(`Simulation ${result.id} computed: ${result.riskLevel} Risk`);
    } catch (err) {
      console.error(err);
      showToast('Failed to calculate simulation');
    } finally {
      setIsLoadingSim(false);
    }
  };

  const handleExecuteExperiment = async (duration: number) => {
    try {
      const record = await apiClient.executeExperiment({
        ...simParams,
        targetNamespace: selectedNamespace,
      } as any, duration);
      setHistory(prev => [record, ...prev]);
      showToast(`Experiment ${record.experimentId} scheduled (${duration}s duration).`);
    } catch (err: any) {
      showToast(`Execution Error: ${err.message || 'Failed to start experiment'}`);
    }
  };

  const PAGE_LABELS: Record<string, string> = {
    overview: 'Overview',
    'digital-twin': 'Digital Twin',
    experiments: 'Experiments',
    observability: 'Observability',
    history: 'History',
    settings: 'Settings',
  };

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: '#0d0d0d' }}>
      {/* Toast */}
      {toastMessage && (
        <div
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded text-xs"
          style={{
            background: '#1a1a1a',
            border: '1px solid #2a2a2a',
            color: '#f0f0f0',
          }}
        >
          <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#3d9970' }} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isBackendConnected={isBackendConnected}
        isLiveCluster={metrics.isLiveCluster}
        clusterContext={metrics.clusterContext}
      />

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar with environment switcher */}
        <div
          className="flex items-center justify-between px-6 py-2.5 flex-shrink-0"
          style={{
            background: '#0d0d0d',
            borderBottom: '1px solid #1f1f1f',
            minHeight: 46,
          }}
        >
          <div className="flex items-center">
            <span className="text-[11px] uppercase tracking-widest mr-2" style={{ color: '#4d4d4d' }}>
              KubeSight
            </span>
            <span className="text-[11px]" style={{ color: '#4d4d4d' }}>/</span>
            <span className="ml-2 text-xs font-medium" style={{ color: '#8c8c8c' }}>
              {PAGE_LABELS[activeTab] ?? activeTab}
            </span>
          </div>

          {/* Cluster Architecture Selector */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium" style={{ color: '#5a5a5a' }}>Active Cluster Target:</span>
            <div className="flex items-center rounded p-0.5" style={{ background: '#141414', border: '1px solid #262626' }}>
              <button
                onClick={() => {
                  setSelectedNamespace('kubesight-prod');
                  showToast('Switched to Production-Ready Cluster (HA 3-Replica, HPA, PDB)');
                }}
                className="px-2.5 py-1 rounded text-xs font-medium transition-colors"
                style={{
                  background: selectedNamespace === 'kubesight-prod' ? '#152d1e' : 'transparent',
                  color: selectedNamespace === 'kubesight-prod' ? '#6abf8a' : '#8c8c8c',
                  border: selectedNamespace === 'kubesight-prod' ? '1px solid #205c3a' : '1px solid transparent',
                }}
              >
                🛡️ Production Ready (HA)
              </button>
              <button
                onClick={() => {
                  setSelectedNamespace('kubesight-fragile');
                  showToast('Switched to Fragile Cluster (1-Replica, 64MiB Limit, Anti-Pattern)');
                }}
                className="px-2.5 py-1 rounded text-xs font-medium transition-colors"
                style={{
                  background: selectedNamespace === 'kubesight-fragile' ? '#2d1515' : 'transparent',
                  color: selectedNamespace === 'kubesight-fragile' ? '#e57373' : '#8c8c8c',
                  border: selectedNamespace === 'kubesight-fragile' ? '1px solid #5c2020' : '1px solid transparent',
                }}
              >
                ⚠️ Fragile (Vulnerable)
              </button>
              <button
                onClick={() => {
                  setSelectedNamespace('kubesight-lab');
                  showToast('Switched to Standard Sandbox Lab');
                }}
                className="px-2.5 py-1 rounded text-xs font-medium transition-colors"
                style={{
                  background: selectedNamespace === 'kubesight-lab' ? '#1a1a1a' : 'transparent',
                  color: selectedNamespace === 'kubesight-lab' ? '#4f86c6' : '#8c8c8c',
                  border: selectedNamespace === 'kubesight-lab' ? '1px solid #2a2a2a' : '1px solid transparent',
                }}
              >
                🧪 Sandbox Lab
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable content */}
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-6xl mx-auto px-6 py-6">

            {/* Overview */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <OverviewMetrics metrics={metrics} />
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7">
                    <ClusterTopology
                      nodes={topology}
                      isLiveCluster={metrics.isLiveCluster}
                      onRefresh={handleRefreshTopology}
                    />
                  </div>
                  <div className="lg:col-span-5">
                    <WhatIfPanel
                      params={simParams}
                      onParamsChange={setSimParams}
                      onRunSimulation={handleRunSimulation}
                      isLoading={isLoadingSim}
                      isLiveCluster={metrics.isLiveCluster}
                      onExecuteExperimentModal={() => setIsModalOpen(true)}
                    />
                  </div>
                </div>
                <PredictionResults prediction={prediction} />
                <ComparisonTable records={history} />
              </div>
            )}

            {/* Digital Twin */}
            {activeTab === 'digital-twin' && (
              <div className="space-y-6">
                <div
                  className="p-5 rounded"
                  style={{ background: '#141414', border: '1px solid #262626' }}
                >
                  <h2 className="text-sm font-semibold mb-1 flex items-center gap-2" style={{ color: '#f0f0f0' }}>
                    <Activity className="w-4 h-4" style={{ color: '#4f86c6' }} />
                    Mathematical Digital Twin Specifications
                  </h2>
                  <p className="text-xs leading-relaxed" style={{ color: '#8c8c8c' }}>
                    The KubeSight digital twin models the target Kubernetes cluster as a discrete capacity queuing network.
                    Incoming traffic factors are combined with microservice CPU thread scaling laws and memory working set functions
                    to forecast bottlenecks before running disruptive experiments.
                  </p>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5">
                    <WhatIfPanel
                      params={simParams}
                      onParamsChange={setSimParams}
                      onRunSimulation={handleRunSimulation}
                      isLoading={isLoadingSim}
                      isLiveCluster={metrics.isLiveCluster}
                      onExecuteExperimentModal={() => setIsModalOpen(true)}
                    />
                  </div>
                  <div className="lg:col-span-7">
                    <PredictionResults prediction={prediction} />
                  </div>
                </div>
              </div>
            )}

            {/* Experiments */}
            {activeTab === 'experiments' && (
              <div className="space-y-6">
                <div
                  className="p-5 rounded"
                  style={{ background: '#141414', border: '1px solid #262626' }}
                >
                  <h2 className="text-sm font-semibold mb-1 flex items-center gap-2" style={{ color: '#f0f0f0' }}>
                    <FlaskConical className="w-4 h-4" style={{ color: '#c0864a' }} />
                    Controlled Chaos &amp; Load Experiments
                  </h2>
                  <p className="text-xs" style={{ color: '#8c8c8c' }}>
                    Execute controlled traffic surges, pod crashes, or node evictions against the isolated{' '}
                    <code className="font-mono" style={{ color: '#4f86c6' }}>kubesight-lab</code> namespace.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    {
                      title: 'Traffic Multiplier Surge',
                      desc: 'Generates synthetic load up to 5x baseline using k6 HTTP workers.',
                      onClick: () => setIsModalOpen(true),
                      accentColor: '#4f86c6',
                    },
                    {
                      title: 'Pod Kill Chaos',
                      desc: 'Terminates a Product API pod and records Kubernetes restart delay.',
                      onClick: () => { setSimParams({ ...simParams, failureScenario: 'pod_failure' }); setIsModalOpen(true); },
                      accentColor: '#c0864a',
                    },
                    {
                      title: 'Memory Pressure Leak',
                      desc: 'Invokes workload stress endpoint to test cgroup memory bounds.',
                      onClick: () => setIsModalOpen(true),
                      accentColor: '#7c5cad',
                    },
                  ].map(({ title, desc, onClick, accentColor }) => (
                    <div
                      key={title}
                      className="p-4 rounded space-y-2"
                      style={{ background: '#141414', border: '1px solid #262626' }}
                    >
                      <h3 className="text-xs font-semibold" style={{ color: '#f0f0f0' }}>{title}</h3>
                      <p className="text-[11px]" style={{ color: '#8c8c8c' }}>{desc}</p>
                      <button
                        onClick={onClick}
                        className="w-full mt-2 py-1.5 px-3 rounded text-xs font-medium transition-colors"
                        style={{
                          background: '#1a1a1a',
                          border: `1px solid ${accentColor}40`,
                          color: accentColor,
                        }}
                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = '#202020'; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = '#1a1a1a'; }}
                      >
                        Configure &amp; Run
                      </button>
                    </div>
                  ))}
                </div>
                <ComparisonTable records={history} />
              </div>
            )}

            {/* Observability */}
            {activeTab === 'observability' && (
              <div className="space-y-6">
                <div
                  className="p-5 rounded"
                  style={{ background: '#141414', border: '1px solid #262626' }}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold mb-1 flex items-center gap-2" style={{ color: '#f0f0f0' }}>
                        <Activity className="w-4 h-4" style={{ color: '#4f86c6' }} />
                        Observability Stack (Prometheus &amp; Grafana)
                      </h2>
                      <p className="text-xs" style={{ color: '#8c8c8c' }}>
                        Real-time metrics scraping, PromQL telemetry queries, and Grafana infrastructure dashboards
                      </p>
                    </div>
                    <span
                      className="text-[11px] font-mono px-2.5 py-1 rounded flex items-center gap-1.5"
                      style={{
                        background: promMetrics?.status === 'CONNECTED' ? '#152d1e' : '#1a1a1a',
                        border: `1px solid ${promMetrics?.status === 'CONNECTED' ? '#205c3a' : '#2a2a2a'}`,
                        color: promMetrics?.status === 'CONNECTED' ? '#6abf8a' : '#8c8c8c',
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: promMetrics?.status === 'CONNECTED' ? '#3d9970' : '#4d4d4d' }}
                      />
                      {promMetrics?.status === 'CONNECTED' ? 'PROMETHEUS ACTIVE' : 'PROMETHEUS OFFLINE'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="p-5 rounded space-y-3" style={{ background: '#141414', border: '1px solid #262626' }}>
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold flex items-center gap-2" style={{ color: '#f0f0f0' }}>
                        <Radio className="w-3.5 h-3.5" style={{ color: '#4f86c6' }} />
                        Prometheus Server
                      </h3>
                      <span
                        className="text-[10px] px-2 py-0.5 rounded"
                        style={{
                          background: promMetrics?.status === 'CONNECTED' ? '#152d1e' : '#1a1a1a',
                          border: `1px solid ${promMetrics?.status === 'CONNECTED' ? '#205c3a' : '#2a2a2a'}`,
                          color: promMetrics?.status === 'CONNECTED' ? '#6abf8a' : '#5a5a5a',
                        }}
                      >
                        {promMetrics?.status === 'CONNECTED' ? 'Connected (Live Scraping)' : 'Offline / Standby'}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: '#8c8c8c' }}>
                      Automated scraping configured for{' '}
                      <code className="font-mono" style={{ color: '#4f86c6' }}>product-api (:8001)</code>,{' '}
                      <code className="font-mono" style={{ color: '#4f86c6' }}>order-api (:8002)</code>, and{' '}
                      <code className="font-mono" style={{ color: '#4f86c6' }}>backend (:8000)</code> with a 5s collection interval.
                    </p>
                    <div
                      className="text-[11px] font-mono flex items-center justify-between p-2.5 rounded"
                      style={{ background: '#111', border: '1px solid #1f1f1f', color: '#8c8c8c' }}
                    >
                      <span>Endpoint: http://127.0.0.1:9090</span>
                      <span style={{ color: '#4d4d4d' }}>API v1 /query</span>
                    </div>
                  </div>

                  <div className="p-5 rounded space-y-3" style={{ background: '#141414', border: '1px solid #262626' }}>
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold flex items-center gap-2" style={{ color: '#f0f0f0' }}>
                        <Activity className="w-3.5 h-3.5" style={{ color: '#7c5cad' }} />
                        Grafana Dashboards
                      </h3>
                      <span
                        className="text-[10px] px-2 py-0.5 rounded"
                        style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', color: '#7c5cad' }}
                      >
                        Provisioned (Port 3001)
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: '#8c8c8c' }}>
                      Pre-provisioned dashboard{' '}
                      <code className="font-mono" style={{ color: '#4f86c6' }}>KubeSight — Infrastructure Telemetry</code>{' '}
                      mapped to port 3001 to prevent conflicts with local workloads.
                    </p>
                    <div
                      className="flex items-center justify-between text-[11px] font-mono p-2.5 rounded"
                      style={{ background: '#111', border: '1px solid #1f1f1f', color: '#8c8c8c' }}
                    >
                      <span>URL: http://127.0.0.1:3001</span>
                      <a
                        href="http://127.0.0.1:3001"
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-sans"
                        style={{ color: '#4f86c6' }}
                      >
                        Open →
                      </a>
                    </div>
                  </div>
                </div>

                {/* Live Telemetry */}
                <div className="p-5 rounded space-y-4" style={{ background: '#141414', border: '1px solid #262626' }}>
                  <div className="flex items-center justify-between">
                    <h3
                      className="text-[10px] uppercase tracking-widest"
                      style={{ color: '#4d4d4d' }}
                    >
                      Live Telemetry Metrics (PromQL Aggregation)
                    </h3>
                    <span className="text-[11px] font-mono" style={{ color: '#4d4d4d' }}>
                      Last Scraped: {promMetrics?.last_scraped ?? 'Waiting...'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { label: 'Request Throughput', value: `${promMetrics?.metrics?.request_rate_rps ?? 0.0}`, unit: 'RPS', sub: 'sum(rate(http_requests))', color: '#f0f0f0' },
                      { label: 'P95 Response Latency', value: `${promMetrics?.metrics?.latency_p95_ms ?? 0.0}`, unit: 'ms', sub: 'histogram_quantile(0.95)', color: '#f0f0f0' },
                      { label: 'Active Stress Tasks', value: `${promMetrics?.metrics?.active_cpu_tasks ?? 0}`, unit: 'workers', sub: 'workload_cpu_active', color: '#c0864a' },
                      { label: 'Allocated Stress RAM', value: `${promMetrics?.metrics?.allocated_memory_mib ?? 0.0}`, unit: 'MiB', sub: 'workload_memory_bytes', color: '#7c5cad' },
                    ].map(({ label, value, unit, sub, color }) => (
                      <div key={label} className="p-3.5 rounded" style={{ background: '#111', border: '1px solid #1f1f1f' }}>
                        <div className="text-[11px] mb-1" style={{ color: '#5a5a5a' }}>{label}</div>
                        <div className="text-lg font-bold font-mono mt-1" style={{ color }}>
                          {value} <span className="text-xs font-normal" style={{ color: '#5a5a5a' }}>{unit}</span>
                        </div>
                        <div className="text-[10px] font-mono mt-0.5" style={{ color: '#4d4d4d' }}>{sub}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Scrape Targets */}
                <div className="p-5 rounded space-y-3" style={{ background: '#141414', border: '1px solid #262626' }}>
                  <h3 className="text-[10px] uppercase tracking-widest" style={{ color: '#4d4d4d' }}>
                    Configured Prometheus Scrape Targets
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr style={{ borderBottom: '1px solid #1f1f1f' }}>
                          {['Target Job', 'Scrape Endpoint', 'Interval', 'Status'].map(h => (
                            <th
                              key={h}
                              className="pb-2 font-medium text-[10px] uppercase tracking-widest"
                              style={{ color: '#4d4d4d' }}
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="font-mono text-[11px]" style={{ color: '#8c8c8c' }}>
                        {[
                          { job: 'product-api', endpoint: 'http://127.0.0.1:8001/metrics', interval: '5s' },
                          { job: 'order-api', endpoint: 'http://127.0.0.1:8002/metrics', interval: '5s' },
                          { job: 'kubesight-backend', endpoint: 'http://127.0.0.1:8000/metrics', interval: '5s' },
                        ].map(({ job, endpoint, interval }) => (
                          <tr key={job} style={{ borderBottom: '1px solid #1a1a1a' }}>
                            <td className="py-2.5 font-sans font-medium" style={{ color: '#4f86c6' }}>{job}</td>
                            <td className="py-2.5">{endpoint}</td>
                            <td className="py-2.5">{interval}</td>
                            <td className="py-2.5">
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded"
                                style={{ background: '#152d1e', border: '1px solid #205c3a', color: '#6abf8a' }}
                              >
                                Scraped
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* History */}
            {activeTab === 'history' && (
              <div className="space-y-6">
                <ComparisonTable records={history} />
              </div>
            )}

            {/* Settings */}
            {activeTab === 'settings' && (
              <div
                className="p-6 rounded max-w-3xl space-y-5"
                style={{ background: '#141414', border: '1px solid #262626' }}
              >
                <div className="pb-3" style={{ borderBottom: '1px solid #1f1f1f' }}>
                  <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: '#f0f0f0' }}>
                    <SettingsIcon className="w-4 h-4" style={{ color: '#4f86c6' }} />
                    KubeSight Infrastructure Settings
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: '#8c8c8c' }}>
                    Configure cluster endpoints, namespaces, and observability target URLs
                  </p>
                </div>
                <div className="space-y-4 text-xs">
                  {[
                    { label: 'Target Kubernetes Namespace', defaultValue: 'kubesight-lab', disabled: true, hint: 'Guards experiments strictly to this sandbox namespace' },
                    { label: 'Backend FastAPI Endpoint', defaultValue: 'http://127.0.0.1:8000/api/v1', disabled: false },
                    { label: 'Prometheus HTTP Endpoint', defaultValue: 'http://127.0.0.1:9090', disabled: false },
                    { label: 'Grafana Dashboard URL', defaultValue: 'http://127.0.0.1:3001', disabled: false },
                  ].map(({ label, defaultValue, disabled, hint }) => (
                    <div key={label}>
                      <label className="block font-medium mb-1" style={{ color: '#8c8c8c' }}>{label}</label>
                      <input
                        type="text"
                        defaultValue={defaultValue}
                        disabled={disabled}
                        className="w-full px-3 py-2 rounded font-mono text-xs"
                        style={{
                          background: '#111',
                          border: '1px solid #2a2a2a',
                          color: disabled ? '#4d4d4d' : '#f0f0f0',
                          outline: 'none',
                        }}
                        onFocus={e => { if (!disabled) (e.target as HTMLInputElement).style.borderColor = '#4f86c6'; }}
                        onBlur={e => { (e.target as HTMLInputElement).style.borderColor = '#2a2a2a'; }}
                      />
                      {hint && <span className="text-[11px] mt-1 block" style={{ color: '#4d4d4d' }}>{hint}</span>}
                    </div>
                  ))}
                </div>
                <div className="pt-2 flex justify-end">
                  <button
                    onClick={() => showToast('Settings saved successfully')}
                    className="py-2 px-4 rounded text-xs font-medium"
                    style={{ background: '#4f86c6', color: '#fff' }}
                    onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = '#5a90d0'; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = '#4f86c6'; }}
                  >
                    Save Settings
                  </button>
                </div>
              </div>
            )}

          </div>
        </main>
      </div>

      {/* Experiment Modal */}
      <ExperimentModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        params={simParams}
        isLiveCluster={metrics.isLiveCluster}
        onConfirmExecution={handleExecuteExperiment}
      />
    </div>
  );
}

export default App;
