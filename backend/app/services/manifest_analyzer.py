"""Static Rule-Based Manifest Analyzer for Kubernetes.

Runs independent of cluster or test execution.
Inspects parsed YAML manifests and generates structured findings for Step 6:
- severity: 'CRITICAL' | 'WARNING' | 'INFO'
- path: YAML path of the affected field
- evidence: Concrete evidence derived from the YAML values
- suggested: Concrete, actionable replacement or configuration
"""
import re
import yaml
from typing import List, Dict, Any, Optional


class ManifestAnalyzer:
    """Analyzes Kubernetes manifests against best-practice production rules."""

    @classmethod
    def analyze(cls, yaml_content: str) -> List[Dict[str, Any]]:
        """Runs rule-based static analysis across all documents in the manifest."""
        findings: List[Dict[str, Any]] = []
        if not yaml_content or not yaml_content.strip():
            return findings

        # Parse YAML safely
        documents: List[Dict[str, Any]] = []
        try:
            raw_docs = list(yaml.safe_load_all(yaml_content))
            documents = [d for d in raw_docs if isinstance(d, dict)]
        except Exception:
            # If standard load fails, try sanitizing lines
            lines = []
            for l in yaml_content.splitlines():
                if l.strip().startswith("image:") and l.startswith("          "):
                    lines.append("      - " + l.strip())
                elif l.strip().startswith("command:") and l.startswith("          "):
                    lines.append("        " + l.strip())
                else:
                    lines.append(l)
            try:
                documents = [d for d in yaml.safe_load_all("\n".join(lines)) if isinstance(d, dict)]
            except Exception:
                pass

        if not documents:
            return findings

        # Check for global resources in manifest
        has_hpa = any(d.get("kind") == "HorizontalPodAutoscaler" for d in documents)
        has_pdb = any(d.get("kind") == "PodDisruptionBudget" for d in documents)

        for doc in documents:
            kind = doc.get("kind", "")
            if kind not in ["Deployment", "StatefulSet"]:
                continue

            metadata = doc.get("metadata", {})
            deploy_name = metadata.get("name", "workload")
            spec = doc.get("spec", {})
            replicas = spec.get("replicas", 1)
            try:
                replicas = int(replicas)
            except (ValueError, TypeError):
                replicas = 1

            template_spec = spec.get("template", {}).get("spec", {})
            containers = template_spec.get("containers", [])

            # Rule 1: replicas == 1 (Single Point of Failure)
            if replicas == 1:
                findings.append({
                    "severity": "CRITICAL",
                    "path": f"{kind}.spec.replicas",
                    "evidence": f"Deployment '{deploy_name}' specifies replicas: 1. A single replica cannot withstand pod crashes or node drainage, resulting in 100% service downtime during failovers.",
                    "suggested": "Set spec.replicas: 2 (minimum for HA) or deploy a HorizontalPodAutoscaler.",
                })

            # Rule 2: No readinessProbe or livenessProbe
            for idx, c in enumerate(containers):
                c_name = c.get("name", f"container-{idx}")
                has_readiness = "readinessProbe" in c
                has_liveness = "livenessProbe" in c

                if not has_readiness:
                    findings.append({
                        "severity": "WARNING",
                        "path": f"{kind}.spec.template.spec.containers[{idx}].readinessProbe",
                        "evidence": f"Container '{c_name}' does not define a readinessProbe. Kubernetes routes incoming traffic immediately upon pod start before the process is ready to serve.",
                        "suggested": "Add readinessProbe with httpGet (path: / or /healthz) or tcpSocket, initialDelaySeconds: 5, periodSeconds: 5.",
                    })
                if not has_liveness:
                    findings.append({
                        "severity": "WARNING",
                        "path": f"{kind}.spec.template.spec.containers[{idx}].livenessProbe",
                        "evidence": f"Container '{c_name}' does not define a livenessProbe. If the application deadlocks or threads hang, Kubernetes cannot detect or restart the container.",
                        "suggested": "Add livenessProbe with httpGet or exec check, periodSeconds: 10, failureThreshold: 3.",
                    })

            # Rule 3: No HPA
            if not has_hpa:
                findings.append({
                    "severity": "WARNING",
                    "path": "HorizontalPodAutoscaler",
                    "evidence": f"No HorizontalPodAutoscaler found for '{deploy_name}'. The workload cannot dynamically scale replicas during traffic surges.",
                    "suggested": f"Add a HorizontalPodAutoscaler targeting {deploy_name} with minReplicas: 2, maxReplicas: 5, and targetCPUUtilizationPercentage: 70.",
                })

            # Rule 4 & 5: Resource bounds (CPU limit <= 2x request, memory limit < 128Mi)
            for idx, c in enumerate(containers):
                c_name = c.get("name", f"container-{idx}")
                resources = c.get("resources", {})
                limits = resources.get("limits", {})
                requests = resources.get("requests", {})

                cpu_lim_m = cls._parse_cpu_millicores(limits.get("cpu"))
                cpu_req_m = cls._parse_cpu_millicores(requests.get("cpu"))
                mem_lim_bytes = cls._parse_memory_bytes(limits.get("memory"))

                # Rule 4: CPU limit <= 2x request with possible throttling
                if cpu_lim_m and cpu_req_m and cpu_lim_m <= (2.0 * cpu_req_m):
                    ratio = round(cpu_lim_m / cpu_req_m, 2)
                    findings.append({
                        "severity": "WARNING",
                        "path": f"{kind}.spec.template.spec.containers[{idx}].resources.limits.cpu",
                        "evidence": f"Container '{c_name}' CPU limit ({limits.get('cpu')}) is only {ratio}× its request ({requests.get('cpu')}). Tight CPU limits trigger Linux CFS quota throttling during traffic spikes.",
                        "suggested": "Set CPU limit to at least 3×-4× request or omit CPU limits while maintaining requests to allow bursting.",
                    })

                # Rule 5: Memory limit < 128Mi
                if mem_lim_bytes is not None and mem_lim_bytes < (128 * 1024 * 1024):
                    mem_str = limits.get("memory")
                    findings.append({
                        "severity": "CRITICAL",
                        "path": f"{kind}.spec.template.spec.containers[{idx}].resources.limits.memory",
                        "evidence": f"Container '{c_name}' memory limit is {mem_str} (< 128Mi). Modern runtimes easily exceed this under concurrent requests, triggering Linux kernel OOMKilled (Exit Code 137).",
                        "suggested": "Increase memory limit to at least 128Mi (e.g. memory: '256Mi').",
                    })

            # Rule 6: No PodDisruptionBudget
            if not has_pdb:
                findings.append({
                    "severity": "INFO",
                    "path": "PodDisruptionBudget",
                    "evidence": f"No PodDisruptionBudget configured. Cluster maintenance operations (node drains, upgrades) can evict all replicas simultaneously.",
                    "suggested": f"Add a PodDisruptionBudget for '{deploy_name}' with minAvailable: 1.",
                })

            # Rule 7: No anti-affinity / topology spread when replicas > 1
            if replicas > 1:
                affinity = template_spec.get("affinity", {})
                pod_anti_affinity = affinity.get("podAntiAffinity")
                topology_spread = template_spec.get("topologySpreadConstraints")

                if not pod_anti_affinity and not topology_spread:
                    findings.append({
                        "severity": "WARNING",
                        "path": f"{kind}.spec.template.spec.affinity.podAntiAffinity",
                        "evidence": f"Deployment '{deploy_name}' has {replicas} replicas but lacks podAntiAffinity or topologySpreadConstraints. Pods may be scheduled on the same node, negating high-availability.",
                        "suggested": "Add podAntiAffinity (preferredDuringSchedulingIgnoredDuringExecution) with topologyKey: kubernetes.io/hostname.",
                    })

            # Rule 8: Latest or untagged image
            for idx, c in enumerate(containers):
                c_name = c.get("name", f"container-{idx}")
                image = c.get("image", "")
                if not image or ":" not in image or image.endswith(":latest"):
                    findings.append({
                        "severity": "WARNING",
                        "path": f"{kind}.spec.template.spec.containers[{idx}].image",
                        "evidence": f"Container '{c_name}' uses image '{image}'. Using ':latest' or omitting tags leads to non-deterministic deployments and unverified runtime updates.",
                        "suggested": "Pin container image to a specific semantic version or digest (e.g. nginx:1.27.0-alpine).",
                    })

        return findings

    @staticmethod
    def _parse_memory_bytes(mem_val: Any) -> Optional[float]:
        if not mem_val:
            return None
        s = str(mem_val).strip()
        multipliers = {
            "Ki": 1024, "Mi": 1024 * 1024, "Gi": 1024 * 1024 * 1024,
            "K": 1000, "M": 1000 * 1000, "G": 1000 * 1000 * 1000,
        }
        for suffix, mult in multipliers.items():
            if s.endswith(suffix):
                try:
                    return float(s[:-len(suffix)]) * mult
                except ValueError:
                    return None
        try:
            return float(s)
        except ValueError:
            return None

    @staticmethod
    def _parse_cpu_millicores(cpu_val: Any) -> Optional[float]:
        if not cpu_val:
            return None
        s = str(cpu_val).strip()
        if s.endswith("m"):
            try:
                return float(s[:-1])
            except ValueError:
                return None
        try:
            return float(s) * 1000.0
        except ValueError:
            return None
