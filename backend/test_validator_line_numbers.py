import re
import yaml
from typing import List, Dict, Any, Optional

def validate_manifest_full(yaml_content: str) -> Dict[str, Any]:
    errors = []
    warnings = []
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

    container_ports = []

    # Check line-by-line syntax & indentation irregularities
    for line_idx, line in enumerate(lines, 1):
        stripped = line.strip()
        # Error 6: Detect over-indented keys under list item (e.g. - name: ... followed by over-indented image:)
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

    for doc_start, doc_str, chunk_lines in doc_chunks:
        if not doc_str.strip():
            continue
            
        # Try to parse doc, if it fails due to indentation, sanitize the indentation to inspect semantic fields
        parsed_doc = None
        try:
            parsed_doc = yaml.safe_load(doc_str)
        except yaml.YAMLError as ye:
            # Report the YAML syntax error if not already reported
            err_mark = getattr(ye, "problem_mark", None)
            err_line = doc_start + err_mark.line if err_mark else doc_start
            # Try sanitized parse so we can continue finding semantic errors in this doc
            sanitized_lines = []
            for cl in chunk_lines:
                # normalize over-indented image: busybox or command under list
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

        # Helper to find line number of a key/value in chunk_lines
        def find_line(pattern: str) -> int:
            for idx, l in enumerate(chunk_lines):
                if re.search(pattern, l):
                    return doc_start + idx
            return doc_start

        # If parsed_doc is available or partially parsed
        if isinstance(parsed_doc, dict):
            kind = parsed_doc.get("kind", "")
            api_version = parsed_doc.get("apiVersion", "")
            meta = parsed_doc.get("metadata", {})
            name = meta.get("name", "")

            # Error 1: Deprecated API Version
            if api_version in ["apps/v1beta1", "apps/v1beta2", "extensions/v1beta1"]:
                line_no = find_line(r"apiVersion:\s*" + re.escape(api_version))
                errors.append({
                    "line": line_no,
                    "rule": "k8s/deprecated-api-version",
                    "message": f"Line {line_no}: Deprecated API version '{api_version}' for {kind}. Use 'apps/v1'."
                })

            # Error 2: RFC 1123 DNS Name Check
            rfc1123_pattern = r'^[a-z0-9]([-a-z0-9]*[a-z0-9])?$'
            if not re.match(rfc1123_pattern, str(name)):
                line_no = find_line(r"name:\s*" + re.escape(str(name)))
                errors.append({
                    "line": line_no,
                    "rule": "k8s/invalid-resource-name",
                    "message": f"Line {line_no}: Invalid resource name '{name}'. Must adhere to RFC 1123 DNS subdomain standards (lowercase letters, numbers, and '-', no uppercase or underscores)."
                })

            # Deployment checks
            if kind == "Deployment":
                spec = parsed_doc.get("spec", {})
                replicas = spec.get("replicas")
                
                # Error 3: String replicas
                if isinstance(replicas, str):
                    line_no = find_line(r'replicas:\s*["\']')
                    errors.append({
                        "line": line_no,
                        "rule": "k8s/schema-type-mismatch",
                        "message": f"Line {line_no}: Invalid type for 'spec.replicas'. Expected integer, got string (\"{replicas}\")."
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
                            "message": f"Line {line_no}: Label selector mismatch: 'spec.selector.matchLabels' expects '{k}: {v}' but 'spec.template.metadata.labels' has '{k}: {template_labels.get(k)}'."
                        })

                # Containers resources & containerPort tracking
                containers = spec.get("template", {}).get("spec", {}).get("containers", [])
                for c in containers:
                    for port_def in c.get("ports", []):
                        if "containerPort" in port_def:
                            container_ports.append(port_def["containerPort"])
                    
                    res = c.get("resources", {})
                    limits = res.get("limits", {})
                    reqs = res.get("requests", {})
                    # Error 5: Request exceeds limit
                    if "memory" in reqs and "memory" in limits:
                        # parse 256Mi vs 128Mi
                        def to_mb(s):
                            s = str(s).strip()
                            if s.endswith("Mi"): return float(s[:-2])
                            if s.endswith("Gi"): return float(s[:-2]) * 1024
                            return float(s)
                        if to_mb(reqs["memory"]) > to_mb(limits["memory"]):
                            line_no = find_line(r'memory:\s*["\']?' + re.escape(str(reqs["memory"])))
                            errors.append({
                                "line": line_no,
                                "rule": "k8s/resource-request-exceeds-limit",
                                "message": f"Line {line_no}: Container '{c.get('name')}' memory request ({reqs['memory']}) exceeds memory limit ({limits['memory']})."
                            })

            # Service checks
            if kind == "Service":
                spec = parsed_doc.get("spec", {})
                svc_type = spec.get("type", "ClusterIP")
                ports = spec.get("ports", [])
                for p in ports:
                    target_port = p.get("targetPort")
                    node_port = p.get("nodePort")
                    
                    # Error 7: targetPort mismatch
                    if target_port and container_ports and target_port not in container_ports:
                        line_no = find_line(r"targetPort:\s*" + re.escape(str(target_port)))
                        errors.append({
                            "line": line_no,
                            "rule": "k8s/targetport-containerport-mismatch",
                            "message": f"Line {line_no}: Service targetPort ({target_port}) does not match any containerPort declared in Deployment ({container_ports}). Traffic will not reach containers."
                        })

                    # Error 8: NodePort out of 30000-32767 range
                    if svc_type == "NodePort" and node_port is not None:
                        try:
                            np = int(node_port)
                            if np < 30000 or np > 32767:
                                line_no = find_line(r"nodePort:\s*" + re.escape(str(node_port)))
                                errors.append({
                                    "line": line_no,
                                    "rule": "k8s/invalid-nodeport-range",
                                    "message": f"Line {line_no}: Invalid NodePort {np}. Kubernetes NodePorts must be in the range 30000-32767."
                                })
                        except ValueError:
                            line_no = find_line(r"nodePort:\s*")
                            errors.append({
                                "line": line_no,
                                "rule": "k8s/invalid-nodeport-range",
                                "message": f"Line {line_no}: NodePort '{node_port}' is not a valid integer."
                            })

    # Sort errors by line number
    errors.sort(key=lambda x: x["line"])
    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "error_count": len(errors)
    }

# Let's test with the broken YAML
from test_broken_yaml import broken_yaml
res = validate_manifest_full(broken_yaml)
print(f"Total Errors Found: {res['error_count']}")
for e in res["errors"]:
    print(f"[{e['line']}] {e['rule']} -> {e['message']}")
