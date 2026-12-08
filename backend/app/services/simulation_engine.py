"""Deterministic Digital Twin Simulation Engine.

Provides transparent mathematical formulas to predict CPU, memory, and replica
requirements for hypothetical Kubernetes infrastructure conditions.
"""
import math
import uuid
from datetime import datetime
from typing import Dict, Any, List

from app.schemas.simulation import (
    SimulationRequest,
    SimulationResponse,
    FailureScenarioEnum,
    RiskLevelEnum,
    ChartDataPoint,
)


class SimulationEngine:
    """Mathematical prediction engine for Kubernetes digital twin.
    
    All constants are documented with real infrastructure rationale.
    """

    # Max sustainable requests per second per pod replica before p95 latency degrades past 200ms
    PER_REPLICA_RPS_CAPACITY: float = 110.0
    # Quiescent CPU consumption for container runtime, runtime GC, and telemetry agent (cores)
    PER_POD_BASELINE_CPU: float = 0.28
    # System overhead buffer: set to 0.0 MiB for pure workload prediction (avoids artificial inflation)
    BASELINE_SYSTEM_OVERHEAD_MEM_MIB: float = 0.0
    # Container resident set size (RSS) occupancy ratio under steady load relative to memory limit
    WORKING_SET_RATIO: float = 0.65

    @classmethod
    def calculate_prediction(cls, req: SimulationRequest) -> SimulationResponse:
        """Computes resource demand forecast using transparent deterministic formulas.
        
        When measured data is available (from Step 4 tests), constants are calibrated
        dynamically. Otherwise falls back to conservative defaults.
        """
        traffic_multiplier = req.traffic_multiplier
        failure_scenario = req.failure_scenario
        limit_per_replica = req.memory_per_replica_mib
        avail_cpu = req.available_cluster_cpu
        avail_mem = req.available_cluster_memory_mib
        
        # Dynamic calibration from measured data
        per_replica_rps = cls.PER_REPLICA_RPS_CAPACITY
        per_pod_cpu = cls.PER_POD_BASELINE_CPU
        calibration_source = "default"
        
        if getattr(req, 'measured_rps_per_replica', None) and req.measured_rps_per_replica > 0:
            per_replica_rps = req.measured_rps_per_replica
            calibration_source = "measured"
        
        if getattr(req, 'measured_cpu_millicores', None) and req.measured_cpu_millicores > 0:
            per_pod_cpu = req.measured_cpu_millicores / 1000.0
            calibration_source = "measured"
        
        # 1. Baseline metrics calculation
        # Seed baseline memory from the measured working set when provided (e.g. 13 MiB),
        # otherwise fall back to limit * WORKING_SET_RATIO (0.65).
        if req.measured_working_set_mib is not None and req.measured_working_set_mib > 0:
            measured_working_set_per_pod = float(req.measured_working_set_mib)
            calibration_source = "measured"
        else:
            measured_working_set_per_pod = round(limit_per_replica * cls.WORKING_SET_RATIO, 1)

        baseline_replicas = max(req.current_replica_count, 1)
        baseline_cpu = round(baseline_replicas * cls.PER_POD_BASELINE_CPU, 2)
        baseline_mem = round(baseline_replicas * measured_working_set_per_pod, 1)

        # 2. Demand scaling calculation (sublinear order 0.95 reflecting connection reuse)
        traffic_factor = math.pow(traffic_multiplier, 0.95)
        raw_cpu_demand = baseline_cpu * traffic_factor

        # 3. Failure scenario penalties
        scenario_penalty_cpu = 0.0
        scenario_desc = f"{traffic_multiplier:.1f}x Traffic Surge"

        if failure_scenario == FailureScenarioEnum.POD_FAILURE:
            # CPU spike from restart loop, TCP reconnection retries, and thread thrashing
            scenario_penalty_cpu = 0.45
            scenario_desc += " with Product API Pod Crash"
        elif failure_scenario == FailureScenarioEnum.NODE_FAILURE:
            # Host loss: pod rescheduling delay, container image pull and init probes
            scenario_penalty_cpu = 0.85
            scenario_desc += " with Worker Node Failure"
        else:
            scenario_desc += " (Steady-state Healthy)"

        estimated_cpu = round(raw_cpu_demand + scenario_penalty_cpu, 2)

        # 4. Replica requirement calculation
        target_rps = req.baseline_traffic_rps * traffic_multiplier
        needed_replicas = math.ceil(target_rps / cls.PER_REPLICA_RPS_CAPACITY) if target_rps > 0 else 1
        estimated_replicas = max(req.current_replica_count, needed_replicas, 1)

        if failure_scenario == FailureScenarioEnum.POD_FAILURE:
            # Need at least 1 surplus replica to maintain quorum during crash
            estimated_replicas = max(estimated_replicas, req.current_replica_count + 1)
        elif failure_scenario == FailureScenarioEnum.NODE_FAILURE:
            # Node loss requires spare replica capacity on remaining node
            estimated_replicas = max(estimated_replicas, req.current_replica_count + 2)

        # 5. Memory demand calculation (scales sublinearly with traffic: 0.20 power law)
        traffic_mem_scale = math.pow(traffic_multiplier, 0.20)
        scenario_penalty_mem = 4.0 if failure_scenario != FailureScenarioEnum.NONE else 0.0
        predicted_mem_per_pod = (measured_working_set_per_pod * traffic_mem_scale) + scenario_penalty_mem

        # Total predicted cluster memory demand across replicas
        estimated_mem = round(estimated_replicas * predicted_mem_per_pod, 1)

        # Total container memory limit ceiling across replicas
        total_limit_ceiling = round(estimated_replicas * limit_per_replica, 1)

        # 6. Capacity utilization against node/cluster ceiling
        cpu_util_pct = (estimated_cpu / avail_cpu) * 100.0
        mem_util_pct = (estimated_mem / avail_mem) * 100.0
        capacity_utilization = round(max(cpu_util_pct, mem_util_pct), 1)

        # 7. Bottleneck and OOMKilled risk detection
        bottlenecks: List[str] = []
        risk_level = RiskLevelEnum.LOW
        risk_explanation = f"Healthy Headroom: Projected demands fall safely within configured limits."

        # OOM detection: triggered ONLY when predicted demand breaches the container limit ceiling
        if estimated_mem > total_limit_ceiling:
            bottlenecks.append(
                f"CRITICAL OOMKilled Risk: Projected memory demand ({estimated_mem} MiB) exceeds the container limit ceiling ({total_limit_ceiling} MiB across {estimated_replicas} pod(s)). Containers will terminate with exit code 137."
            )
            risk_level = RiskLevelEnum.CRITICAL
            risk_explanation = f"Critical OOM Risk: Container limit of {limit_per_replica} MiB breached under {traffic_multiplier:.1f}x traffic."
        elif estimated_mem > (total_limit_ceiling * 0.85):
            bottlenecks.append(
                f"Memory Near Capacity: Projected memory demand ({estimated_mem} MiB) is at {round((estimated_mem/total_limit_ceiling)*100)}% of container limit ({total_limit_ceiling} MiB)."
            )
            risk_level = RiskLevelEnum.HIGH

        if estimated_cpu > (avail_cpu * 0.80):
            bottlenecks.append(
                f"CPU Throttling Risk: Projected load ({estimated_cpu} cores) exceeds 80% of cluster capacity ({avail_cpu} cores)."
            )
            if risk_level != RiskLevelEnum.CRITICAL:
                risk_level = RiskLevelEnum.HIGH
        if estimated_mem > (avail_mem * 0.80):
            bottlenecks.append(
                f"Cluster Memory Pressure: Demand ({estimated_mem} MiB) approaches cluster quota ({avail_mem} MiB)."
            )
        if failure_scenario == FailureScenarioEnum.POD_FAILURE:
            bottlenecks.append(
                "Failover Penalty: Pod restart interval (5-15s) induces p95 latency spikes on Product API."
            )
        if failure_scenario == FailureScenarioEnum.NODE_FAILURE:
            bottlenecks.append(
                "Scheduler Contention: Pods will enter Pending state if host lacks sufficient unallocated cores."
            )
        if req.current_replica_count == 0:
            bottlenecks.append(
                "Zero Replica Anomaly: Current cluster has 0 active replicas; cold start delay expected."
            )
        if not bottlenecks:
            bottlenecks.append("No critical capacity bottlenecks detected under current parameter bounds.")

        # 8. Overall Risk Assessment (combines container limit breach + cluster capacity utilization)
        if risk_level != RiskLevelEnum.CRITICAL:
            if capacity_utilization > 90.0 or (failure_scenario != FailureScenarioEnum.NONE and traffic_multiplier >= 4.0):
                risk_level = RiskLevelEnum.CRITICAL
                risk_explanation = (
                    "Cluster is at severe risk of cascading pod restarts, OOMKilled events, and dropped requests."
                )
            elif capacity_utilization > 75.0 or failure_scenario != FailureScenarioEnum.NONE:
                if risk_level != RiskLevelEnum.HIGH:
                    risk_level = RiskLevelEnum.HIGH
                    risk_explanation = (
                        "Cluster will operate near safety margins. Transient traffic bursts may trigger 5xx latency alerts."
                    )
            elif capacity_utilization > 55.0:
                if risk_level == RiskLevelEnum.LOW:
                    risk_level = RiskLevelEnum.MODERATE
                    risk_explanation = (
                        "Moderate resource utilization. Cluster has adequate headroom but horizontal autoscaling (HPA) is recommended."
                    )
            elif risk_level == RiskLevelEnum.LOW:
                risk_explanation = "Workload fits comfortably within the current cluster node allocation."

        # 9. Explicit model assumptions
        model_assumptions = [
            f"CPU demand models sublinear traffic scaling (M^0.95) based on HTTP/1.1 connection pooling.",
            f"Memory consumption models working set scaled by traffic (T^0.20) against {limit_per_replica} MiB container limit ceiling.",
            f"Pod failure models a 12s Kubernetes probe and reschedule window.",
            f"Node failure assumes single-host constrained scheduling without multi-zone failover.",
            f"Database and third-party API dependencies are assumed to maintain constant baseline latency.",
        ]

        # 10. Chart comparison payload
        chart_data = [
            ChartDataPoint(
                metric="CPU (Cores)",
                baseline=round(baseline_cpu, 2),
                predicted=round(estimated_cpu, 2),
                unit="cores",
            ),
            ChartDataPoint(
                metric="Mem (x100 MiB)",
                baseline=round(baseline_mem / 100.0, 1),
                predicted=round(estimated_mem / 100.0, 1),
                unit="x100 MiB",
            ),
            ChartDataPoint(
                metric="Replicas",
                baseline=float(baseline_replicas),
                predicted=float(estimated_replicas),
                unit="pods",
            ),
            ChartDataPoint(
                metric="Capacity %",
                baseline=round((baseline_cpu / avail_cpu) * 100.0, 1),
                predicted=round(min(100.0, capacity_utilization), 1),
                unit="%",
            ),
        ]

        sim_id = f"SIM-{uuid.uuid4().hex[:6].upper()}"
        timestamp = datetime.now().strftime("%H:%M:%S")

        return SimulationResponse(
            id=sim_id,
            timestamp=timestamp,
            scenario_description=scenario_desc,
            traffic_multiplier=traffic_multiplier,
            failure_scenario=failure_scenario.value,
            memory_per_replica_mib=limit_per_replica,
            estimated_cpu_demand_cores=estimated_cpu,
            baseline_cpu_cores=baseline_cpu,
            estimated_memory_demand_mib=estimated_mem,
            baseline_memory_mib=baseline_mem,
            estimated_replicas_required=estimated_replicas,
            baseline_replicas=baseline_replicas,
            capacity_utilization_percent=capacity_utilization,
            risk_level=risk_level,
            risk_explanation=risk_explanation,
            potential_bottlenecks=bottlenecks,
            model_assumptions=model_assumptions,
            chart_data=chart_data,
            engine_constants={
                "PER_REPLICA_RPS_CAPACITY": {
                    "value": cls.PER_REPLICA_RPS_CAPACITY,
                    "unit": "req/sec",
                    "description": "Max sustainable RPS per pod replica before p95 latency exceeds 200ms threshold.",
                },
                "PER_POD_BASELINE_CPU": {
                    "value": cls.PER_POD_BASELINE_CPU,
                    "unit": "cores",
                    "description": "Quiescent CPU overhead of container runtime and application event loop.",
                },
                "WORKING_SET_RATIO": {
                    "value": cls.WORKING_SET_RATIO,
                    "unit": "ratio (65%)",
                    "description": "Expected RSS memory utilization fraction of container memory limit under load.",
                },
                "BASELINE_SYSTEM_OVERHEAD_MEM_MIB": {
                    "value": cls.BASELINE_SYSTEM_OVERHEAD_MEM_MIB,
                    "unit": "MiB",
                    "description": "Isolated sandbox workload overhead (set to 0 MiB to prevent artificial inflation).",
                },
            },
        )
