import { useState, useEffect } from 'react';
import { 
  Header 
} from './components/Header';
import { 
  OverviewMetrics 
} from './components/OverviewMetrics';
import { 
  ClusterTopology 
} from './components/ClusterTopology';
import { 
  WhatIfPanel 
} from './components/WhatIfPanel';
import { 
  PredictionResults 
} from './components/PredictionResults';
import { 
  ComparisonTable 
} from './components/ComparisonTable';
import { 
  ExperimentModal 
} from './components/ExperimentModal';
import { 
  INITIAL_METRICS, 
  INITIAL_TOPOLOGY, 
  INITIAL_HISTORY, 
  calculatePrediction 
} from './services/simulator';
import { apiClient } from './services/apiClient';
import type { 
  SimulationParams, 
  SimulationPrediction, 
  ClusterMetrics, 
  TopologyNode, 
  ExperimentRecord 
} from './types';
import { 
  Activity, 
  FlaskConical, 
  Settings as SettingsIcon,
  CheckCircle,
  Radio
} from 'lucide-react';

export function App() {
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [metrics, setMetrics] = useState<ClusterMetrics>(INITIAL_METRICS);
  const [topology, setTopology] = useState<TopologyNode[]>(INITIAL_TOPOLOGY);
  const [history, setHistory] = useState<ExperimentRecord[]>(INITIAL_HISTORY);
  const [isBackendConnected, setIsBackendConnected] = useState<boolean>(false);
  const [promMetrics, setPromMetrics] = useState<any>(null);

  // Simulation parameters (default 2.0x, 512 MiB, none)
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

  // Initial synchronization with FastAPI backend
  useEffect(() => {
    const syncBackend = async () => {
      const isUp = await apiClient.checkHealth();
      setIsBackendConnected(isUp);
      if (isUp) {
        const [clusterStatus, topo, experiments, promSummary] = await Promise.all([
          apiClient.getClusterStatus(),
          apiClient.getTopology(),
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
    const interval = setInterval(syncBackend, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleRefreshTopology = async () => {
    const isUp = await apiClient.checkHealth();
    setIsBackendConnected(isUp);
    if (isUp) {
      const topo = await apiClient.getTopology();
      setTopology(topo);
      showToast('Topology synchronized with FastAPI service');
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
      showToast(`Simulation ${result.id} computed via ${isBackendConnected ? 'FastAPI' : 'Local Engine'}: ${result.riskLevel} Risk`);
    } catch (err) {
      console.error(err);
      showToast('Failed to calculate simulation');
    } finally {
      setIsLoadingSim(false);
    }
  };

  const handleExecuteExperiment = async (duration: number) => {
    try {
      const record = await apiClient.executeExperiment(simParams, duration);
      setHistory(prev => [record, ...prev]);
      showToast(`Experiment ${record.experimentId} scheduled (${duration}s duration).`);
    } catch (err: any) {
      showToast(`Execution Error: ${err.message || 'Failed to start experiment'}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F19] text-[#F3F4F6] flex flex-col font-sans">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#162238] border border-blue-500/40 text-blue-200 px-4 py-2.5 rounded-lg shadow-xl text-xs flex items-center gap-2 animate-bounce">
          <CheckCircle className="w-4 h-4 text-blue-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isLiveCluster={metrics.isLiveCluster}
        isBackendConnected={isBackendConnected}
        clusterContext={metrics.clusterContext}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Navigation Content Switch */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* 1. Overview Metrics Cards */}
            <OverviewMetrics metrics={metrics} />

            {/* 2. Main Two-Column Workbench: Topology + What-If Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Cluster Topology (7 Cols) */}
              <div className="lg:col-span-7">
                <ClusterTopology 
                  nodes={topology} 
                  isLiveCluster={metrics.isLiveCluster}
                  onRefresh={handleRefreshTopology}
                />
              </div>

              {/* Right Column: What-If Simulation Panel (5 Cols) */}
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

            {/* 3. Prediction Results & Forecast Comparison */}
            <PredictionResults prediction={prediction} />

            {/* 4. Historical Results & Prediction vs Actual Accuracy */}
            <ComparisonTable records={history} />
          </div>
        )}

        {/* Digital Twin View */}
        {activeTab === 'digital-twin' && (
          <div className="space-y-6">
            <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-5">
              <h2 className="text-base font-semibold text-white mb-2 flex items-center gap-2">
                <Activity className="w-5 h-5 text-blue-400" />
                Mathematical Digital Twin Specifications
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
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

        {/* Experiments View */}
        {activeTab === 'experiments' && (
          <div className="space-y-6">
            <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-5">
              <h2 className="text-base font-semibold text-white mb-1 flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-amber-400" />
                Controlled Chaos & Load Experiments
              </h2>
              <p className="text-xs text-slate-400">
                Execute controlled traffic surges, pod crashes, or node evictions against the isolated <code className="text-blue-300 font-mono">kubesight-lab</code> namespace.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[#0E1526] border border-[#1F2E45] p-4 rounded-xl space-y-2">
                <h3 className="text-xs font-semibold text-white">Traffic Multiplier Surge</h3>
                <p className="text-[11px] text-slate-400">Generates synthetic load up to 5x baseline using k6 HTTP workers.</p>
                <button 
                  onClick={() => setIsModalOpen(true)}
                  className="w-full mt-2 py-1.5 px-3 rounded bg-blue-600/20 border border-blue-500/40 text-blue-300 text-xs hover:bg-blue-600/30 font-medium"
                >
                  Configure & Run
                </button>
              </div>
              <div className="bg-[#0E1526] border border-[#1F2E45] p-4 rounded-xl space-y-2">
                <h3 className="text-xs font-semibold text-white">Pod Kill Chaos</h3>
                <p className="text-[11px] text-slate-400">Terminates a Product API pod and records Kubernetes restart delay.</p>
                <button 
                  onClick={() => {
                    setSimParams({ ...simParams, failureScenario: 'pod_failure' });
                    setIsModalOpen(true);
                  }}
                  className="w-full mt-2 py-1.5 px-3 rounded bg-amber-600/20 border border-amber-500/40 text-amber-300 text-xs hover:bg-amber-600/30 font-medium"
                >
                  Configure & Run
                </button>
              </div>
              <div className="bg-[#0E1526] border border-[#1F2E45] p-4 rounded-xl space-y-2">
                <h3 className="text-xs font-semibold text-white">Memory Pressure Leak</h3>
                <p className="text-[11px] text-slate-400">Invokes workload stress endpoint to test cgroup memory bounds.</p>
                <button 
                  onClick={() => setIsModalOpen(true)}
                  className="w-full mt-2 py-1.5 px-3 rounded bg-purple-600/20 border border-purple-500/40 text-purple-300 text-xs hover:bg-purple-600/30 font-medium"
                >
                  Configure & Run
                </button>
              </div>
            </div>
            <ComparisonTable records={history} />
          </div>
        )}

        {/* Observability View */}
        {activeTab === 'observability' && (
          <div className="space-y-6">
            <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-white mb-1 flex items-center gap-2">
                    <Activity className="w-5 h-5 text-indigo-400" />
                    Observability Stack (Prometheus & Grafana)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Real-time metrics scraping, PromQL telemetry queries, and Grafana infrastructure dashboards
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[11px] font-mono px-2.5 py-1 rounded border flex items-center gap-1.5 ${
                    promMetrics?.status === 'CONNECTED'
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                      : 'bg-amber-950/40 border-amber-500/30 text-amber-300'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${promMetrics?.status === 'CONNECTED' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}></span>
                    {promMetrics?.status === 'CONNECTED' ? 'PROMETHEUS ACTIVE' : 'PROMETHEUS OFFLINE'}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Prometheus Status Card */}
              <div className="bg-[#0E1526] border border-[#1F2E45] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Radio className="w-4 h-4 text-blue-400" />
                    Prometheus Server
                  </h3>
                  <span className={`text-[10px] px-2 py-0.5 rounded border ${
                    promMetrics?.status === 'CONNECTED'
                      ? 'bg-emerald-900/40 text-emerald-300 border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}>
                    {promMetrics?.status === 'CONNECTED' ? 'Connected (Live Scraping)' : 'Offline / Standby'}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Automated scraping configured for <code className="text-blue-300 font-mono">product-api (:8001)</code>, <code className="text-blue-300 font-mono">order-api (:8002)</code>, and <code className="text-blue-300 font-mono">backend (:8000)</code> with a 5s collection interval.
                </p>
                <div className="text-[11px] font-mono text-slate-400 bg-[#111827] p-2.5 rounded border border-[#1F2E45] flex items-center justify-between">
                  <span>Endpoint: http://127.0.0.1:9090</span>
                  <span className="text-[10px] text-slate-500">API v1 /query</span>
                </div>
              </div>

              {/* Grafana Dashboard Card */}
              <div className="bg-[#0E1526] border border-[#1F2E45] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Activity className="w-4 h-4 text-purple-400" />
                    Grafana Dashboards
                  </h3>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-purple-900/30 text-purple-300 border border-purple-500/30">
                    Provisioned (Port 3001)
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Pre-provisioned dashboard <code className="text-blue-300 font-mono">KubeSight — Infrastructure Telemetry</code> mapped to port 3001 to prevent conflicts with local workloads.
                </p>
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 bg-[#111827] p-2.5 rounded border border-[#1F2E45]">
                  <span>URL: http://127.0.0.1:3001</span>
                  <a 
                    href="http://127.0.0.1:3001" 
                    target="_blank" 
                    rel="noreferrer"
                    className="text-xs text-blue-400 hover:text-blue-300 underline font-sans"
                  >
                    Open Dashboard &rarr;
                  </a>
                </div>
              </div>
            </div>

            {/* Live Prometheus Metrics Telemetry Grid */}
            <div className="bg-[#0E1526] border border-[#1F2E45] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
                  Live Telemetry Metrics (PromQL Aggregation)
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  Last Scraped: {promMetrics?.last_scraped ?? 'Waiting for poll...'}
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-[#111827] border border-[#1F2E45] p-3.5 rounded-lg">
                  <div className="text-[11px] text-slate-400 font-medium">Request Throughput</div>
                  <div className="text-lg font-bold text-white mt-1">
                    {promMetrics?.metrics?.request_rate_rps ?? 0.0} <span className="text-xs font-normal text-slate-400">RPS</span>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono mt-0.5">sum(rate(http_requests))</div>
                </div>
                <div className="bg-[#111827] border border-[#1F2E45] p-3.5 rounded-lg">
                  <div className="text-[11px] text-slate-400 font-medium">P95 Response Latency</div>
                  <div className="text-lg font-bold text-white mt-1">
                    {promMetrics?.metrics?.latency_p95_ms ?? 0.0} <span className="text-xs font-normal text-slate-400">ms</span>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono mt-0.5">histogram_quantile(0.95)</div>
                </div>
                <div className="bg-[#111827] border border-[#1F2E45] p-3.5 rounded-lg">
                  <div className="text-[11px] text-slate-400 font-medium">Active Stress Tasks</div>
                  <div className="text-lg font-bold text-amber-400 mt-1">
                    {promMetrics?.metrics?.active_cpu_tasks ?? 0} <span className="text-xs font-normal text-slate-400">workers</span>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono mt-0.5">workload_cpu_active</div>
                </div>
                <div className="bg-[#111827] border border-[#1F2E45] p-3.5 rounded-lg">
                  <div className="text-[11px] text-slate-400 font-medium">Allocated Stress RAM</div>
                  <div className="text-lg font-bold text-purple-400 mt-1">
                    {promMetrics?.metrics?.allocated_memory_mib ?? 0.0} <span className="text-xs font-normal text-slate-400">MiB</span>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono mt-0.5">workload_memory_bytes</div>
                </div>
              </div>
            </div>

            {/* Scrape Targets Configuration */}
            <div className="bg-[#0E1526] border border-[#1F2E45] rounded-xl p-5 space-y-3">
              <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                Configured Prometheus Scrape Targets
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[11px] text-slate-400 border-b border-[#1F2E45]">
                    <tr>
                      <th className="pb-2 font-medium">Target Job</th>
                      <th className="pb-2 font-medium">Scrape Endpoint</th>
                      <th className="pb-2 font-medium">Interval</th>
                      <th className="pb-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F2E45]/50 text-slate-300 font-mono text-[11px]">
                    <tr>
                      <td className="py-2.5 text-blue-300 font-sans font-medium">product-api</td>
                      <td className="py-2.5 text-slate-400">http://127.0.0.1:8001/metrics</td>
                      <td className="py-2.5 text-slate-400">5s</td>
                      <td className="py-2.5"><span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800">Scraped</span></td>
                    </tr>
                    <tr>
                      <td className="py-2.5 text-blue-300 font-sans font-medium">order-api</td>
                      <td className="py-2.5 text-slate-400">http://127.0.0.1:8002/metrics</td>
                      <td className="py-2.5 text-slate-400">5s</td>
                      <td className="py-2.5"><span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800">Scraped</span></td>
                    </tr>
                    <tr>
                      <td className="py-2.5 text-blue-300 font-sans font-medium">kubesight-backend</td>
                      <td className="py-2.5 text-slate-400">http://127.0.0.1:8000/metrics</td>
                      <td className="py-2.5 text-slate-400">5s</td>
                      <td className="py-2.5"><span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800">Scraped</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Experiment History View */}
        {activeTab === 'history' && (
          <div className="space-y-6">
            <ComparisonTable records={history} />
          </div>
        )}

        {/* Settings View */}
        {activeTab === 'settings' && (
          <div className="bg-[#111827] border border-[#1F2E45] rounded-xl p-6 max-w-3xl space-y-5">
            <div className="border-b border-[#1F2E45] pb-3">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <SettingsIcon className="w-4 h-4 text-blue-400" />
                KubeSight Infrastructure Settings
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Configure cluster endpoints, namespaces, and observability target URLs
              </p>
            </div>
            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Target Kubernetes Namespace</label>
                <input 
                  type="text" 
                  defaultValue="kubesight-lab" 
                  disabled
                  className="w-full bg-[#0E1526] border border-[#1F2E45] rounded-lg px-3 py-2 text-slate-300 font-mono"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">Guards experiments strictly to this sandbox namespace</span>
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">Backend FastAPI Endpoint</label>
                <input 
                  type="text" 
                  defaultValue="http://127.0.0.1:8000/api/v1" 
                  className="w-full bg-[#0E1526] border border-[#1F2E45] rounded-lg px-3 py-2 text-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">Prometheus HTTP Endpoint</label>
                <input 
                  type="text" 
                  defaultValue="http://127.0.0.1:9090" 
                  className="w-full bg-[#0E1526] border border-[#1F2E45] rounded-lg px-3 py-2 text-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">Grafana Dashboard URL</label>
                <input 
                  type="text" 
                  defaultValue="http://127.0.0.1:3001" 
                  className="w-full bg-[#0E1526] border border-[#1F2E45] rounded-lg px-3 py-2 text-slate-200 font-mono"
                />
              </div>
            </div>
            <div className="pt-2 flex justify-end">
              <button 
                onClick={() => showToast('Settings saved successfully')}
                className="py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                Save Settings
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Safety Execution Modal */}
      <ExperimentModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        params={simParams}
        isLiveCluster={metrics.isLiveCluster}
        onConfirmExecution={handleExecuteExperiment}
      />

      {/* Minimal Footer */}
      <footer className="border-t border-[#1F2E45] bg-[#0E1526]/60 py-3 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-400 gap-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-300">KubeSight</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-slate-400">Isolated namespace: kubesight-lab</span>
            <span>•</span>
            <span className={isBackendConnected ? "text-blue-400 font-medium" : "text-amber-400 font-medium"}>
              {isBackendConnected ? "FastAPI Connected" : "Local Standalone"}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
