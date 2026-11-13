import type { 
  SimulationParams, 
  SimulationPrediction, 
  ClusterMetrics, 
  TopologyNode, 
  ExperimentRecord 
} from '../types';
import { calculatePrediction, INITIAL_METRICS, INITIAL_TOPOLOGY, INITIAL_HISTORY } from './simulator';

const BACKEND_BASE_URL = typeof window !== 'undefined' && window.location.port === '8000'
  ? ''
  : 'http://127.0.0.1:8000';

export interface BackendHealth {
  status: string;
  service: string;
  version: string;
  target_namespace: string;
}

export const apiClient = {
  /**
   * Checks backend connectivity
   */
  async checkHealth(): Promise<boolean> {
    try {
      const res = await fetch(`${BACKEND_BASE_URL}/health`, { method: 'GET' });
      if (!res.ok) return false;
      const data = await res.json();
      return data.status === 'UP';
    } catch {
      return false;
    }
  },

  /**
   * Fetches real live pods from the active Kubernetes control plane
   */
  async getLivePods(namespace?: string): Promise<import('../types').LivePodRecord[]> {
    try {
      const url = namespace 
        ? `${BACKEND_BASE_URL}/api/v1/cluster/pods?namespace=${encodeURIComponent(namespace)}`
        : `${BACKEND_BASE_URL}/api/v1/cluster/pods`;
      const res = await fetch(url);
      if (!res.ok) return [];
      return await res.json();
    } catch {
      return [];
    }
  },

  /**
   * Fetches cluster status from FastAPI with optional namespace selector
   */
  async getClusterStatus(namespace?: string): Promise<ClusterMetrics> {
    try {
      const url = namespace 
        ? `${BACKEND_BASE_URL}/api/v1/cluster/status?namespace=${encodeURIComponent(namespace)}`
        : `${BACKEND_BASE_URL}/api/v1/cluster/status`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch status');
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
    } catch {
      return INITIAL_METRICS;
    }
  },

  /**
   * Fetches service topology from FastAPI with optional namespace selector
   */
  async getTopology(namespace?: string): Promise<TopologyNode[]> {
    try {
      const url = namespace 
        ? `${BACKEND_BASE_URL}/api/v1/cluster/topology?namespace=${encodeURIComponent(namespace)}`
        : `${BACKEND_BASE_URL}/api/v1/cluster/topology`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch topology');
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
    } catch {
      return INITIAL_TOPOLOGY;
    }
  },

  /**
   * Sends What-If parameters to FastAPI backend simulation engine
   */
  async runSimulation(params: SimulationParams): Promise<SimulationPrediction> {
    try {
      const payload = {
        traffic_multiplier: params.trafficMultiplier,
        failure_scenario: params.failureScenario,
        memory_per_replica_mib: params.memoryPerReplicaMiB,
        baseline_traffic_rps: 120.0,
        current_replica_count: 4,
        available_cluster_cpu: 4.0,
        available_cluster_memory_mib: 8192.0,
      };

      const res = await fetch(`${BACKEND_BASE_URL}/api/v1/simulations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error(`Backend error: ${res.statusText}`);
      }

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
    } catch (err) {
      console.warn('Backend unavailable, falling back to local simulation model:', err);
      return calculatePrediction(params);
    }
  },

  /**
   * Staging controlled experiment via backend
   */
  async executeExperiment(
    params: SimulationParams, 
    durationSeconds: number
  ): Promise<ExperimentRecord> {
    try {
      const payload = {
        traffic_multiplier: params.trafficMultiplier,
        failure_scenario: params.failureScenario,
        memory_per_replica_mib: params.memoryPerReplicaMiB,
        duration_seconds: durationSeconds,
        target_namespace: 'kubesight-lab',
        run_live_workload: true,
        confirmed: true,
      };

      const res = await fetch(`${BACKEND_BASE_URL}/api/v1/experiments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.detail || 'Execution error');
      }

      const data = await res.json();
      const r = data.record;
      return {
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
      };
    } catch (err) {
      console.warn('Backend experiment API unavailable, recording locally:', err);
      return {
        experimentId: `EXP-${Math.floor(1000 + Math.random() * 9000)}`,
        scenario: `${params.trafficMultiplier}x Traffic ${params.failureScenario !== 'none' ? `(${params.failureScenario})` : ''}`,
        trafficMultiplier: params.trafficMultiplier,
        predictionStatus: 'SUCCESS',
        executionStatus: 'PREDICTED_ONLY',
        predictedCpu: round(1.12 * Math.pow(params.trafficMultiplier, 0.95), 2),
        predictedMemMiB: round((4 * params.memoryPerReplicaMiB * 0.65) + 200, 1),
        duration: `${durationSeconds}s`,
        timestamp: new Date().toLocaleTimeString(),
      };
    }
  },

  /**
   * Fetches experiment history from FastAPI
   */
  async getExperiments(): Promise<ExperimentRecord[]> {
    try {
      const res = await fetch(`${BACKEND_BASE_URL}/api/v1/experiments`);
      if (!res.ok) throw new Error('Failed to fetch experiments');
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
    } catch {
      return INITIAL_HISTORY;
    }
  },

  /**
   * Fetches real Prometheus metrics summary from FastAPI proxy
   */
  async getMetricsSummary(): Promise<any> {
    try {
      const res = await fetch(`${BACKEND_BASE_URL}/api/v1/metrics/summary`);
      if (!res.ok) throw new Error('Failed to fetch metrics summary');
      return await res.json();
    } catch {
      return {
        status: 'DISCONNECTED',
        is_live_telemetry: false,
        metrics: {
          request_rate_rps: 0.0,
          latency_p95_ms: 0.0,
          active_cpu_tasks: 0,
          allocated_memory_mib: 0.0,
          orders_placed_total: 0,
        },
        targets: [],
        notice: 'Prometheus endpoint unreachable.',
      };
    }
  },

  /**
   * Fetches Prometheus active scrape targets from FastAPI proxy
   */
  async getMetricsTargets(): Promise<any[]> {
    try {
      const res = await fetch(`${BACKEND_BASE_URL}/api/v1/metrics/targets`);
      if (!res.ok) throw new Error('Failed to fetch targets');
      return await res.json();
    } catch {
      return [];
    }
  }
};

function round(val: number, decimals: number): number {
  return parseFloat(val.toFixed(decimals));
}
