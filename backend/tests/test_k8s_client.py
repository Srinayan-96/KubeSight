from unittest.mock import MagicMock, patch
from app.services.k8s_client import K8sClient


def test_k8s_client_offline_status():
    """Verify offline fallback behavior when cluster is disconnected."""
    client = K8sClient()
    with patch.object(client, "is_cluster_online", return_value=False):
        status = client.get_cluster_status()
        assert status.is_live_cluster is False
        assert "offline" in status.cluster_context
        assert status.running_pods == 4
        assert status.total_pods == 4
        assert status.pod_health == "healthy"


def test_k8s_client_offline_topology():
    """Verify offline blueprint topology includes standard microservice chain."""
    client = K8sClient()
    with patch.object(client, "is_cluster_online", return_value=False):
        topology = client.get_topology()
        assert topology.is_live is False
        assert len(topology.nodes) == 4
        node_ids = [n.id for n in topology.nodes]
        assert "product-api" in node_ids
        assert "order-api" in node_ids
        assert "ingress-gw" in node_ids


def test_k8s_client_live_mocked_status():
    """Verify real cluster telemetry parsing when Kubernetes API is online."""
    client = K8sClient()
    client._core_api = MagicMock()
    
    # Mock pod list
    mock_pod_1 = MagicMock()
    mock_pod_1.status.phase = "Running"
    mock_pod_2 = MagicMock()
    mock_pod_2.status.phase = "Running"
    mock_pod_3 = MagicMock()
    mock_pod_3.status.phase = "Pending"
    
    mock_pods = MagicMock()
    mock_pods.items = [mock_pod_1, mock_pod_2, mock_pod_3]
    client._core_api.list_namespaced_pod.return_value = mock_pods
    
    # Mock node list
    mock_node = MagicMock()
    mock_nodes = MagicMock()
    mock_nodes.items = [mock_node]
    client._core_api.list_node.return_value = mock_nodes
    
    with patch.object(client, "is_cluster_online", return_value=True):
        status = client.get_cluster_status()
        assert status.is_live_cluster is True
        assert status.running_pods == 2
        assert status.total_pods == 3
        assert status.pod_health == "degraded"  # 2 running < 3 total
        assert "live" in status.cluster_context


def test_k8s_client_live_mocked_topology():
    """Verify dynamic topology generation from live Kubernetes Deployments."""
    client = K8sClient()
    client._apps_api = MagicMock()
    client._core_api = MagicMock()
    
    mock_dep = MagicMock()
    mock_dep.metadata.name = "product-api"
    mock_dep.spec.replicas = 2
    mock_dep.status.ready_replicas = 2
    
    mock_deps = MagicMock()
    mock_deps.items = [mock_dep]
    client._apps_api.list_namespaced_deployment.return_value = mock_deps
    
    with patch.object(client, "is_cluster_online", return_value=True):
        topology = client.get_topology()
        assert topology.is_live is True
        assert any(n.id == "product-api" and n.replicas == 2 for n in topology.nodes)


def test_k8s_client_terminate_pod_offline():
    client = K8sClient()
    with patch.object(client, "is_cluster_online", return_value=False):
        success, msg = client.terminate_pod("test-pod-123")
        assert success is False
        assert "offline" in msg.lower()


def test_k8s_client_terminate_pod_live():
    client = K8sClient()
    client._core_api = MagicMock()
    
    with patch.object(client, "is_cluster_online", return_value=True):
        success, msg = client.terminate_pod("product-api-987abc")
        assert success is True
        assert "termination requested" in msg.lower()
        client._core_api.delete_namespaced_pod.assert_called_once_with(
            name="product-api-987abc",
            namespace="kubesight-lab",
            _request_timeout=3.0,
        )
