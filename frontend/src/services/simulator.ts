import type { 
  SimulationParams, 
  SimulationPrediction, 
  ClusterMetrics, 
  TopologyNode, 
  ExperimentRecord 
} from '../types';

export const INITIAL_METRICS: ClusterMetrics = {
  runningPods: 4,
  totalPods: 4,
  podHealth: 'healthy',
  cpuUtilizationPercent: 28,
  cpuUsedCores: 1.12,
  cpuTotalCores: 4.00,
  memoryUtilizationPercent: 34,
  memoryUsedGiB: 2.72,
  memoryTotalGiB: 8.00,
  activeSimulationsCount: 1,
  isLiveCluster: false,
  clusterContext: 'minikube-local (offline)',
  lastUpdated: 'Just now',
};

export const INITIAL_TOPOLOGY: TopologyNode[] = [
  {
    id: 'ingress-gw',
    name: 'Ingress Controller',
    role: 'Traffic Ingress Gateway',
    type: 'traffic',
    replicas: 1,
    status: 'healthy',
    cpuUsage: '60m',
    memoryUsage: '94 MiB',
    rps: 120,
    latencyMs: 3.8,
    namespace: 'ingress-nginx',
  },
  {
    id: 'product-api',
    name: 'Product API Service',
    role: 'FastAPI Catalog & Pricing Engine',
    type: 'service',
    replicas: 2,
    status: 'healthy',
    cpuUsage: '220m',
    memoryUsage: '340 MiB',
    rps: 85,
    latencyMs: 14.2,
    namespace: 'kubesight-lab',
  },
  {
    id: 'order-api',
    name: 'Order API Service',
    role: 'FastAPI Checkout & Processing',
    type: 'service',
    replicas: 2,
    status: 'healthy',
    cpuUsage: '180m',
    memoryUsage: '290 MiB',
    rps: 35,
    latencyMs: 18.6,
    namespace: 'kubesight-lab',
  },
  {
    id: 'redis-worker',
    name: 'Worker & Cache Layer',
    role: 'In-Memory State & Task Queue',
    type: 'worker',
    replicas: 1,
    status: 'healthy',
    cpuUsage: '40m',
    memoryUsage: '110 MiB',
    rps: 120,
    latencyMs: 1.2,
    namespace: 'kubesight-lab',
  },
];

export const INITIAL_HISTORY: ExperimentRecord[] = [
  {
    experimentId: 'EXP-1001',
    scenario: 'Baseline Normal Operation',
    trafficMultiplier: 1.0,
    predictionStatus: 'SUCCESS',
    executionStatus: 'MEASURED',
    predictedCpu: 1.10,
    actualCpu: 1.12,
    predictedMemMiB: 830,
    actualMemMiB: 834,
    predictionError: '1.8%',
    duration: '60s',
    timestamp: '2026-10-21 15:45:00',
  },
  {
    experimentId: 'EXP-1002',
    scenario: '2.0x Load Surge',
    trafficMultiplier: 2.0,
    predictionStatus: 'SUCCESS',
    executionStatus: 'MEASURED',
    predictedCpu: 2.15,
    actualCpu: 2.24,
    predictedMemMiB: 1420,
    actualMemMiB: 1450,
    predictionError: '4.1%',
    duration: '45s',
    timestamp: '2026-10-21 16:05:12',
  },
  {
    experimentId: 'EXP-1003',
    scenario: 'Pod Termination Stress',
    trafficMultiplier: 2.5,
    predictionStatus: 'WARNING',
    executionStatus: 'PREDICTED_ONLY',
    predictedCpu: 2.85,
    predictedMemMiB: 1780,
    duration: '30s',
    timestamp: '2026-10-21 16:15:30',
  },
];

export function calculatePrediction(params: SimulationParams): SimulationPrediction {
  const { trafficMultiplier, failureScenario, memoryPerReplicaMiB } = params;

  const baselineCpu = 1.12;
  const baselineMem = 834;
  const baselineReplicas = 4;
  const clusterTotalCpu = 4.0;
  const clusterTotalMemMiB = 8192;

  const trafficFactor = Math.pow(trafficMultiplier, 0.95);
  let predictedCpu = baselineCpu * trafficFactor;

  let scenarioPenaltyCpu = 0;
  let scenarioDesc = `${trafficMultiplier.toFixed(1)}x Traffic Multiplier`;

  if (failureScenario === 'pod_failure') {
    scenarioPenaltyCpu = 0.45;
    scenarioDesc += ' with Product API Pod Crash';
  } else if (failureScenario === 'node_failure') {
    scenarioPenaltyCpu = 0.85;
    scenarioDesc += ' with Node Failure';
  } else {
    scenarioDesc += ' (Steady-state)';
  }

  predictedCpu += scenarioPenaltyCpu;

  const targetRps = 120 * trafficMultiplier;
  let estimatedReplicas = Math.max(2, Math.ceil(targetRps / 110));

  if (failureScenario === 'pod_failure') {
    estimatedReplicas = Math.max(estimatedReplicas, 3);
  }

  const predictedMemoryMiB = (estimatedReplicas * memoryPerReplicaMiB * 0.65) + 200;

  const cpuUtilizationPct = (predictedCpu / clusterTotalCpu) * 100;
  const memUtilizationPct = (predictedMemoryMiB / clusterTotalMemMiB) * 100;
  const capacityUtilizationPercent = Math.max(cpuUtilizationPct, memUtilizationPct);

  const potentialBottlenecks: string[] = [];
  if (predictedCpu > 3.2) {
    potentialBottlenecks.push(`CPU Quota Warning: Projected load of ${predictedCpu.toFixed(2)} cores exceeds 80% node capacity`);
  }
  if (predictedMemoryMiB > 3200) {
    potentialBottlenecks.push(`Memory Pressure: Aggregate container limits reach ${(predictedMemoryMiB / 1024).toFixed(1)} GiB, risking eviction`);
  }
  if (failureScenario === 'pod_failure') {
    potentialBottlenecks.push('Failover Lag: 5-15s readiness probe window will create temporary request backlog');
  }
  if (failureScenario === 'node_failure') {
    potentialBottlenecks.push('Scheduler Constraint: Pending pods will fail to bind if node capacity is unpartitioned');
  }
  if (potentialBottlenecks.length === 0) {
    potentialBottlenecks.push('No critical capacity bottlenecks detected under current parameter bounds');
  }

  let riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' = 'LOW';
  let riskExplanation = 'Workload fits comfortably within the current cluster node allocation.';

  if (capacityUtilizationPercent > 90 || (failureScenario !== 'none' && trafficMultiplier >= 4.0)) {
    riskLevel = 'CRITICAL';
    riskExplanation = 'Cluster is at severe risk of cascading pod restarts, OOMKilled events, and request dropouts under this load.';
  } else if (capacityUtilizationPercent > 75 || failureScenario !== 'none') {
    riskLevel = 'HIGH';
    riskExplanation = 'Cluster will operate near safety margins. Pod restarts or transient traffic bursts may trigger 5xx latency alerts.';
  } else if (capacityUtilizationPercent > 55) {
    riskLevel = 'MODERATE';
    riskExplanation = 'Moderate resource utilization. Cluster has adequate headroom but horizontal autoscaling (HPA) is recommended.';
  }

  const modelAssumptions = [
    `CPU demand models sublinear traffic scaling (M^0.95) based on keep-alive HTTP/1.1 pooling.`,
    `Memory consumption assumes active working set at ~65% of the configured ${memoryPerReplicaMiB} MiB limit.`,
    `Pod failure models a 12s Kubernetes recovery interval with transient CPU spikes.`,
    `Node failure models a single-node eviction simulation without multi-zone failover.`,
    `Database and external network latency are modeled as constant non-degrading baselines.`,
  ];

  const chartData = [
    {
      metric: 'CPU (Cores)',
      baseline: parseFloat(baselineCpu.toFixed(2)),
      predicted: parseFloat(predictedCpu.toFixed(2)),
      unit: 'cores',
    },
    {
      metric: 'Mem (x100 MiB)',
      baseline: parseFloat((baselineMem / 100).toFixed(1)),
      predicted: parseFloat((predictedMemoryMiB / 100).toFixed(1)),
      unit: 'x100 MiB',
    },
    {
      metric: 'Replicas',
      baseline: baselineReplicas,
      predicted: estimatedReplicas,
      unit: 'pods',
    },
    {
      metric: 'Capacity %',
      baseline: 28,
      predicted: Math.min(100, Math.round(capacityUtilizationPercent)),
      unit: '%',
    },
  ];

  return {
    id: `SIM-${Math.floor(100000 + Math.random() * 900000)}`,
    timestamp: new Date().toLocaleTimeString(),
    scenarioDescription: scenarioDesc,
    trafficMultiplier,
    failureScenario,
    memoryPerReplicaMiB,
    estimatedCpuDemandCores: predictedCpu,
    baselineCpuCores: baselineCpu,
    estimatedMemoryDemandMiB: predictedMemoryMiB,
    baselineMemoryMiB: baselineMem,
    estimatedReplicasRequired: estimatedReplicas,
    baselineReplicas: baselineReplicas,
    capacityUtilizationPercent,
    riskLevel,
    riskExplanation,
    potentialBottlenecks,
    modelAssumptions,
    chartData,
  };
}
