import type {
  SimulationParams,
  SimulationPrediction,
  ClusterMetrics,
  TopologyNode,
  ExperimentRecord,
  LivePodRecord,
} from '../types';

const BACKEND_BASE_URL =
  typeof window !== 'undefined' && window.location.port === '8000'
    ? ''
    : 'http://127.0.0.1:8000';

export interface BackendHealth {
  status: string;
  service: string;
  version: string;
  target_namespace: string;
}

/** Throws with a clear message if the backend is unreachable or returns an error. */
async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${BACKEND_BASE_URL}${path}`, init);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.clone().json();
      console.warn(`[API ${res.status}] ${path} raw error body:`, body);
      if (Array.isArray(body.detail)) {
        // Render FastAPI's validation error array as "field: message"
        detail = body.detail
          .map((err: any) => {
            const field = Array.isArray(err.loc) ? err.loc.slice(1).join('.') : (err.loc || 'field');
            return `${field}: ${err.msg || JSON.stringify(err)}`;
          })
          .join('; ');
      } else if (typeof body.detail === 'object' && body.detail !== null) {
        detail = JSON.stringify(body.detail);
      } else if (body.detail) {
        detail = String(body.detail);
      }
    } catch {
      /* ignore parse failure */
    }
    throw new Error(`API error ${res.status}: ${detail}`);
  }
  return res;
}

export const apiClient = {
  /** Checks backend connectivity — returns true/false, never throws. */
  async checkHealth(): Promise<boolean> {
    try {
      const res = await fetch(`${BACKEND_BASE_URL}/health`);
      if (!res.ok) return false;
      const data = await res.json();
      return data.status === 'UP';
    } catch {
      return false;
    }
  },

  /** Live pods from the Kubernetes control plane for a given namespace. */
  async getLivePods(namespace?: string): Promise<LivePodRecord[]> {
    const url = namespace
      ? `/api/v1/cluster/pods?namespace=${encodeURIComponent(namespace)}`
      : `/api/v1/cluster/pods`;
    const res = await apiFetch(url);
    return res.json();
  },

  /** Cluster CPU / memory / pod stats. */
  async getClusterStatus(namespace?: string): Promise<ClusterMetrics> {
    const url = namespace
      ? `/api/v1/cluster/status?namespace=${encodeURIComponent(namespace)}`
      : `/api/v1/cluster/status`;
    const res = await apiFetch(url);
    const data = await res.json();
    return {
      runningPods: data.running_pods,
      totalPods: data.total_pods,
      podHealth: data.pod_health,
      cpuUtilizationPercent: data.cpu_utilization_percent,
      cpuUsedCores: data.cpu_used_cores,
      cpuTotalCores: data.cpu_total_cores,
      memoryUtilizationPercent: data.memory_utilization_percent,
      memoryUsedGiB: data.memory_used_gib,
      memoryTotalGiB: data.memory_total_gib,
      activeSimulationsCount: data.active_simulations_count,
      isLiveCluster: data.is_live_cluster,
      clusterContext: data.cluster_context,
      lastUpdated: data.last_updated,
    };
  },

  /** Service topology graph. */
  async getTopology(namespace?: string): Promise<TopologyNode[]> {
    const url = namespace
      ? `/api/v1/cluster/topology?namespace=${encodeURIComponent(namespace)}`
      : `/api/v1/cluster/topology`;
    const res = await apiFetch(url);
    const data = await res.json();
    return data.nodes.map((n: any) => ({
      id: n.id,
      name: n.name,
      role: n.role,
      type: n.type,
      replicas: n.replicas,
      status: n.status,
      cpuUsage: n.cpu_usage,
      memoryUsage: n.memory_usage,
      rps: n.rps,
      latencyMs: n.latency_ms,
      namespace: n.namespace,
    }));
  },

  /**
   * Runs the What-If simulation on the backend SimulationEngine.
   * baselineValues, if provided, seed the engine from real sandbox measurements.
   */
  async runSimulation(
    params: SimulationParams,
    baselineValues?: {
      current_replica_count?: number;
      baseline_traffic_rps?: number;
      available_cluster_cpu?: number;
      available_cluster_memory_mib?: number;
      measured_working_set_mib?: number;
    }
  ): Promise<SimulationPrediction> {
    const payload = {
      traffic_multiplier: params.trafficMultiplier,
      failure_scenario: params.failureScenario,
      memory_per_replica_mib: params.memoryPerReplicaMiB,
      measured_working_set_mib: baselineValues?.measured_working_set_mib,
      baseline_traffic_rps: baselineValues?.baseline_traffic_rps ?? 120.0,
      current_replica_count: baselineValues?.current_replica_count ?? 4,
      available_cluster_cpu: baselineValues?.available_cluster_cpu ?? 4.0,
      available_cluster_memory_mib: baselineValues?.available_cluster_memory_mib ?? 8192.0,
    };

    const res = await apiFetch('/api/v1/simulations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    return {
      id: data.id,
      timestamp: data.timestamp,
      scenarioDescription: data.scenario_description,
      trafficMultiplier: data.traffic_multiplier,
      failureScenario: data.failure_scenario,
      memoryPerReplicaMiB: data.memory_per_replica_mib,
      estimatedCpuDemandCores: data.estimated_cpu_demand_cores,
      baselineCpuCores: data.baseline_cpu_cores,
      estimatedMemoryDemandMiB: data.estimated_memory_demand_mib,
      baselineMemoryMiB: data.baseline_memory_mib,
      estimatedReplicasRequired: data.estimated_replicas_required,
      baselineReplicas: data.baseline_replicas,
      capacityUtilizationPercent: data.capacity_utilization_percent,
      riskLevel: data.risk_level,
      riskExplanation: data.risk_explanation,
      potentialBottlenecks: data.potential_bottlenecks,
      modelAssumptions: data.model_assumptions,
      chartData: data.chart_data,
    };
  },

  /** Validates a YAML manifest. */
  async validateManifest(yamlContent: string) {
    const res = await apiFetch('/api/v1/workload/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yaml_content: yamlContent }),
    });
    return res.json();
  },

  /** Runs static rule analysis against manifest YAML. */
  async analyzeManifest(yamlContent: string) {
    const res = await apiFetch('/api/v1/workload/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yaml_content: yamlContent }),
    });
    return res.json();
  },

  /** Deploys a validated manifest into an ephemeral sandbox namespace. */
  async deploySandbox(yamlContent: string, namespacePrefix = 'sandbox', maxPods = 10) {
    const res = await apiFetch('/api/v1/workload/deploy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yaml_content: yamlContent, namespace_prefix: namespacePrefix, max_pods: maxPods }),
    });
    return res.json();
  },

  /** Runs a load or pod-failure test against a sandbox namespace. */
  async testSandbox(
    namespace: string,
    scenarioType: 'traffic' | 'pod_failure',
    trafficMultiplier = 1.0,
    durationSeconds = 30,
    thresholds?: {
      max_p95_latency_ms?: number;
      max_error_rate_pct?: number;
      max_cpu_throttling_pct?: number;
    }
  ) {
    const res = await apiFetch('/api/v1/workload/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        namespace,
        scenario_type: scenarioType,
        traffic_multiplier: trafficMultiplier,
        duration_seconds: durationSeconds,
        thresholds,
      }),
    });
    return res.json();
  },

  /** Lists all active sandboxes with age, status, pod count, CPU, and memory use. */
  async listSandboxes(): Promise<any[]> {
    const res = await apiFetch('/api/v1/workload/sandboxes');
    const data = await res.json();
    return data.sandboxes || [];
  },

  /** Deletes a specific sandbox by namespace name. Retains experiment records. */
  async deleteSandbox(namespace: string) {
    const res = await apiFetch(`/api/v1/workload/sandbox/${encodeURIComponent(namespace)}`, {
      method: 'DELETE',
    });
    return res.json();
  },

  /** Tears down a sandbox namespace. */
  async teardownSandbox(namespace: string) {
    const res = await apiFetch(
      `/api/v1/workload/teardown?namespace=${encodeURIComponent(namespace)}`,
      { method: 'DELETE' }
    );
    return res.json();
  },

  /** Fetches the three sample manifests from the backend. */
  async getSamples() {
    const res = await apiFetch('/api/v1/workload/samples');
    return res.json();
  },

  /**
   * Fetches experiment history from the persistence store.
   * Returns only real records — throws if backend is unreachable.
   */
  async getExperiments(): Promise<ExperimentRecord[]> {
    // DynamicSandboxManager writes ExperimentRecords to the same persistence store
    // via /api/v1/workload/test -> store.save_experiment().
    // We fetch them from the persistence layer directly via the sandbox workflow,
    // so this endpoint is kept for the ComparisonTable in Step 6.
    const res = await apiFetch('/api/v1/workload/experiments');
    const data = await res.json();
    return data.map((r: any) => ({
      experimentId: r.experiment_id,
      scenario: r.scenario,
      trafficMultiplier: r.traffic_multiplier,
      predictionStatus: r.prediction_status,
      executionStatus: r.execution_status,
      predictedCpu: r.predicted_cpu,
      actualCpu: r.actual_cpu ?? undefined,
      predictedMemMiB: r.predicted_mem_mib,
      actualMemMiB: r.actual_mem_mib ?? undefined,
      predictionError: r.prediction_error ?? undefined,
      duration: r.duration,
      timestamp: r.timestamp,
    }));
  },

  /** Prometheus metrics summary. */
  async getMetricsSummary(): Promise<any> {
    const res = await apiFetch('/api/v1/metrics/summary');
    return res.json();
  },

  /** Prometheus active scrape targets. */
  async getMetricsTargets(): Promise<any[]> {
    const res = await apiFetch('/api/v1/metrics/targets');
    return res.json();
  },

  /** Sandbox health: pod counts, resource usage, Prometheus/Grafana status. */
  async getSandboxHealth(namespace: string): Promise<any> {
    const res = await apiFetch(`/api/v1/observability/sandbox/${encodeURIComponent(namespace)}/health`);
    return res.json();
  },

  /** Overall observability stack status. */
  async getObservabilityStatus(): Promise<any> {
    const res = await apiFetch('/api/v1/observability/status');
    return res.json();
  },
};
