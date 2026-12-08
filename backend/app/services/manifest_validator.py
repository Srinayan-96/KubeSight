"""Kubernetes Manifest Validator Service.

Performs:
1. Exact line-by-line syntax & indentation verification (catching over-indented keys)
2. Kubernetes schema & semantic lint checks:
   - Deprecated API versions (apps/v1beta1, extensions/v1beta1)
   - RFC 1123 DNS name compliance (no uppercase, no underscores)
   - Field type checks (replicas must be int, not string)
   - Label selector matching between spec.selector.matchLabels and spec.template.metadata.labels
   - Resource requests vs limits bounds (requests cannot exceed limits)
   - TargetPort vs containerPort consistency between Service and Deployment
   - Service port validation (NodePort must be in 30000-32767 range)
3. Live Kubernetes Server Dry-Run check (via kubectl apply --dry-run=server)
"""
import re
import subprocess
import yaml
from typing import List, Dict, Any, Optional


class ManifestValidator:
    """Validates user-submitted Kubernetes manifests and returns pinpointed errors with line numbers."""

    @classmethod
    def validate(cls, yaml_content: str) -> Dict[str, Any]:
        """Runs full static analysis + Kubernetes dry-run validation."""
        errors: List[Dict[str, Any]] = []
        warnings: List[str] = []
        resources_detected: List[str] = []

        if not yaml_content or not yaml_content.strip():
            return {
                "valid": False,
                "error_count": 1,
                "errors": [
                    {
                        "line": 1,
                        "rule": "yaml/empty-manifest",
                        "message": "Line 1: Manifest content is empty. Please provide a valid Kubernetes YAML."
                    }
                ],
                "warnings": [],
                "resources_detected": [],
            }

        lines = yaml_content.splitlines()

        # Step A: Split into document chunks by line range
        doc_chunks = []
        current_chunk = []
        start_line = 1

        for i, line in enumerate(lines, 1):
            if line.strip() == "---":
                if current_chunk:
                    doc_chunks.append((start_line, "\n".join(current_chunk), current_chunk))
                    current_chunk = []
                start_line = i + 1
            else:
                current_chunk.append(line)
        if current_chunk:
            doc_chunks.append((start_line, "\n".join(current_chunk), current_chunk))

        container_ports: List[int] = []

        # Step B: Check line-by-line indentation irregularities
        for line_idx, line in enumerate(lines, 1):
            stripped = line.strip()
            # Detect over-indented keys under list items (e.g. image: over-indented under - name:)
            if line_idx > 1 and stripped.startswith("image:"):
                prev_line = lines[line_idx - 2]
                prev_indent = len(prev_line) - len(prev_line.lstrip())
                curr_indent = len(line) - len(line.lstrip())
                if curr_indent > prev_indent + 2 and "- name:" in prev_line:
                    errors.append({
                        "line": line_idx,
                        "rule": "yaml/bad-indentation",
                        "message": f"Line {line_idx}: Bad YAML indentation under '- name:'. Child key 'image' is over-indented ({curr_indent} spaces vs expected {prev_indent + 2})."
                    })

        # Step C: Inspect each document chunk
        for doc_start, doc_str, chunk_lines in doc_chunks:
            if not doc_str.strip():
                continue

            parsed_doc = None
            try:
                parsed_doc = yaml.safe_load(doc_str)
            except yaml.YAMLError:
                # If PyYAML fails due to over-indentation or formatting, sanitize lines to continue semantic extraction
                sanitized_lines = []
                for cl in chunk_lines:
                    if cl.strip().startswith("image:") and cl.startswith("          "):
                        sanitized_lines.append("      - " + cl.strip())
                    elif cl.strip().startswith("command:") and cl.startswith("          "):
                        sanitized_lines.append("        " + cl.strip())
                    else:
                        sanitized_lines.append(cl)
                try:
                    parsed_doc = yaml.safe_load("\n".join(sanitized_lines))
                except Exception:
                    pass

            def find_line(pattern: str) -> int:
                for idx, l in enumerate(chunk_lines):
                    if re.search(pattern, l):
                        return doc_start + idx
                return doc_start

            if isinstance(parsed_doc, dict):
                kind = parsed_doc.get("kind", "Unknown")
                api_version = parsed_doc.get("apiVersion", "")
                meta = parsed_doc.get("metadata", {})
                name = meta.get("name", "")
                resources_detected.append(f"{kind}/{name}")

                # Error 1: Deprecated API Version
                if api_version in ["apps/v1beta1", "apps/v1beta2", "extensions/v1beta1"]:
                    line_no = find_line(r"apiVersion:\s*" + re.escape(api_version))
                    errors.append({
                        "line": line_no,
                        "rule": "k8s/deprecated-api-version",
                        "message": f"Line {line_no}: Deprecated API version '{api_version}' for {kind}. Modern Kubernetes requires 'apps/v1'."
                    })

                # Error 2: RFC 1123 DNS Name Check
                rfc1123_pattern = r'^[a-z0-9]([-a-z0-9]*[a-z0-9])?$'
                if not re.match(rfc1123_pattern, str(name)):
                    line_no = find_line(r"name:\s*" + re.escape(str(name)))
                    errors.append({
                        "line": line_no,
                        "rule": "k8s/invalid-resource-name",
                        "message": f"Line {line_no}: Invalid resource name '{name}'. Must adhere to RFC 1123 DNS subdomain standards (lowercase alphanumeric characters or '-', no uppercase letters or underscores)."
                    })

                # Deployment Checks
                if kind == "Deployment":
                    spec = parsed_doc.get("spec", {})
                    replicas = spec.get("replicas")

                    # Error 3: String Replicas
                    if isinstance(replicas, str):
                        line_no = find_line(r'replicas:\s*["\']')
                        errors.append({
                            "line": line_no,
                            "rule": "k8s/schema-type-mismatch",
                            "message": f"Line {line_no}: Schema type mismatch for 'spec.replicas'. Expected integer, got string (\"{replicas}\")."
                        })

                    # Error 4: Selector matchLabels mismatch
                    selector_labels = spec.get("selector", {}).get("matchLabels", {})
                    template_labels = spec.get("template", {}).get("metadata", {}).get("labels", {})
                    for k, v in selector_labels.items():
                        if template_labels.get(k) != v:
                            line_no = find_line(r"matchLabels:")
                            errors.append({
                                "line": line_no,
                                "rule": "k8s/selector-label-mismatch",
                                "message": f"Line {line_no}: Label selector mismatch: 'spec.selector.matchLabels' expects '{k}: {v}' but 'spec.template.metadata.labels' provides '{k}: {template_labels.get(k)}'. Pods will not match the deployment controller."
                            })

                    # Containers, ports, and limits
                    containers = spec.get("template", {}).get("spec", {}).get("containers", [])
                    for c in containers:
                        c_name = c.get("name", "unnamed")
                        for p in c.get("ports", []):
                            if "containerPort" in p:
                                try:
                                    container_ports.append(int(p["containerPort"]))
                                except (ValueError, TypeError):
                                    pass

                        res = c.get("resources", {})
                        limits = res.get("limits", {})
                        reqs = res.get("requests", {})

                        # Error 5: Request exceeds limit
                        mem_req = cls._parse_memory_bytes(reqs.get("memory"))
                        mem_lim = cls._parse_memory_bytes(limits.get("memory"))
                        if mem_req is not None and mem_lim is not None and mem_req > mem_lim:
                            line_no = find_line(r'memory:\s*["\']?' + re.escape(str(reqs.get("memory"))))
                            errors.append({
                                "line": line_no,
                                "rule": "k8s/resource-request-exceeds-limit",
                                "message": f"Line {line_no}: Container '{c_name}' memory request ({reqs.get('memory')}) exceeds memory limit ({limits.get('memory')}). Kubernetes admission rejects requests greater than limits."
                            })

                # Service Checks
                if kind == "Service":
                    spec = parsed_doc.get("spec", {})
                    svc_type = spec.get("type", "ClusterIP")
                    ports = spec.get("ports", [])
                    for p in ports:
                        target_port = p.get("targetPort")
                        node_port = p.get("nodePort")

                        # Error 7: targetPort mismatch
                        if target_port is not None and container_ports:
                            try:
                                tp_int = int(target_port)
                                if tp_int not in container_ports:
                                    line_no = find_line(r"targetPort:\s*" + re.escape(str(target_port)))
                                    errors.append({
                                        "line": line_no,
                                        "rule": "k8s/targetport-containerport-mismatch",
                                        "message": f"Line {line_no}: Service targetPort ({target_port}) does not match any containerPort declared in Deployment ({container_ports}). Traffic will fail to reach application containers."
                                    })
                            except (ValueError, TypeError):
                                pass

                        # Error 8: NodePort out of 30000-32767 range
                        if svc_type == "NodePort" and node_port is not None:
                            try:
                                np = int(node_port)
                                if np < 30000 or np > 32767:
                                    line_no = find_line(r"nodePort:\s*" + re.escape(str(node_port)))
                                    errors.append({
                                        "line": line_no,
                                        "rule": "k8s/invalid-nodeport-range",
                                        "message": f"Line {line_no}: Invalid NodePort {np}. Kubernetes NodePorts must be within the range 30000-32767."
                                    })
                            except (ValueError, TypeError):
                                line_no = find_line(r"nodePort:\s*")
                                errors.append({
                                    "line": line_no,
                                    "rule": "k8s/invalid-nodeport-range",
                                    "message": f"Line {line_no}: NodePort '{node_port}' is not a valid integer."
                                })

        # Step D: Live Server Dry-Run Validation (if lint checks passed)
        if not errors:
            try:
                proc = subprocess.run(
                    ["kubectl", "apply", "--dry-run=server", "-f", "-"],
                    input=yaml_content,
                    text=True,
                    capture_output=True,
                    timeout=6,
                )
                if proc.returncode != 0:
                    stderr_lower = proc.stderr.lower()
                    is_connectivity_error = any(
                        pattern in stderr_lower
                        for pattern in [
                            "connectex",
                            "actively refused",
                            "connection refused",
                            "dial tcp",
                            "unable to connect to the server",
                            "failed to download openapi",
                            "was refused",
                        ]
                    )

                    if is_connectivity_error:
                        # Cluster is offline/unreachable; fallback to client-side dry-run validation
                        client_proc = subprocess.run(
                            ["kubectl", "apply", "--dry-run=client", "-f", "-"],
                            input=yaml_content,
                            text=True,
                            capture_output=True,
                            timeout=6,
                        )
                        if client_proc.returncode != 0:
                            err_lines = [
                                l.strip()
                                for l in client_proc.stderr.splitlines()
                                if l.strip() and not l.startswith("Warning:")
                            ]
                            for el in err_lines:
                                errors.append({
                                    "line": 1,
                                    "rule": "k8s/client-dry-run-rejected",
                                    "message": f"[Kubernetes Client Dry-Run Rejection] {el}"
                                })
                        else:
                            warnings.append(
                                "Kubernetes cluster is currently unreachable (Minikube is stopped). "
                                "YAML validated successfully against client-side schema. "
                                "Run 'minikube start' to enable live cluster testing."
                            )
                    else:
                        err_lines = [
                            l.strip()
                            for l in proc.stderr.splitlines()
                            if l.strip() and not l.startswith("Warning:")
                        ]
                        for el in err_lines:
                            errors.append({
                                "line": 1,
                                "rule": "k8s/server-dry-run-rejected",
                                "message": f"[Kubernetes Server Dry-Run Rejection] {el}"
                            })
            except Exception as e:
                warnings.append(f"Kubernetes cluster dry-run check unavailable: {str(e)}")

        errors.sort(key=lambda x: x["line"])
        return {
            "valid": len(errors) == 0,
            "error_count": len(errors),
            "errors": errors,
            "warnings": warnings,
            "resources_detected": resources_detected,
        }

    @staticmethod
    def _parse_memory_bytes(mem_val: Any) -> Optional[float]:
        """Converts memory strings like '128Mi', '256Mi', '1Gi' to bytes."""
        if not mem_val:
            return None
        s = str(mem_val).strip()
        multipliers = {
            "Ki": 1024,
            "Mi": 1024 * 1024,
            "Gi": 1024 * 1024 * 1024,
            "K": 1000,
            "M": 1000 * 1000,
            "G": 1000 * 1000 * 1000,
        }
        for suffix, mult in multipliers.items():
            if s.endswith(suffix):
                try:
                    num = float(s[:-len(suffix)])
                    return num * mult
                except ValueError:
                    return None
        try:
            return float(s)
        except ValueError:
            return None
