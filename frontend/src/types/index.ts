export type ClusterHealthStatus = 'healthy' | 'degraded' | 'critical' | 'disconnected';

export interface ClusterMetrics {
  runningPods: number;
  totalPods: number;
  podHealth: ClusterHealthStatus;
  cpuUtilizationPercent: number;
  cpuUsedCores: number;
  cpuTotalCores: number;
  memoryUtilizationPercent: number;
  memoryUsedGiB: number;
  memoryTotalGiB: number;
  activeSimulationsCount: number;
  isLiveCluster: boolean;
  clusterContext: string;
  lastUpdated: string;
}

export interface LivePodRecord {
  name: string;
  namespace: string;
  phase: string;
  ready: boolean;
  restarts: number;
  ip: string;
  node: string;
  created_at: string;
}

export type ServiceNodeType = 'traffic' | 'service' | 'storage' | 'worker';

export interface TopologyNode {
  id: string;
  name: string;
  role: string;
  type: ServiceNodeType;
  replicas: number;
  targetReplicas?: number;
  status: 'healthy' | 'warning' | 'error' | 'stopped';
  cpuUsage: string;
  memoryUsage: string;
  rps: number;
  latencyMs: number;
  namespace: string;
}

export type FailureScenarioType = 'none' | 'pod_failure' | 'node_failure';

export interface SimulationParams {
  trafficMultiplier: number;
  failureScenario: FailureScenarioType;
  memoryPerReplicaMiB: number;
}

export interface SimulationPrediction {
  id: string;
  timestamp: string;
  scenarioDescription: string;
  trafficMultiplier: number;
  failureScenario: FailureScenarioType;
  memoryPerReplicaMiB: number;
  estimatedCpuDemandCores: number;
  baselineCpuCores: number;
  estimatedMemoryDemandMiB: number;
  baselineMemoryMiB: number;
  estimatedReplicasRequired: number;
  baselineReplicas: number;
  capacityUtilizationPercent: number;
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  riskExplanation: string;
  potentialBottlenecks: string[];
  modelAssumptions: string[];
  chartData: {
    metric: string;
    baseline: number;
    predicted: number;
    unit: string;
  }[];
}

export interface ExperimentRecord {
  experimentId: string;
  scenario: string;
  trafficMultiplier: number;
  predictionStatus: 'SUCCESS' | 'WARNING' | 'FAILED';
  executionStatus: 'PREDICTED_ONLY' | 'MEASURED' | 'FAILED';
  predictedCpu: number;
  actualCpu?: number;
  predictedMemMiB: number;
  actualMemMiB?: number;
  predictionError?: string;
  duration: string;
  timestamp: string;
}
