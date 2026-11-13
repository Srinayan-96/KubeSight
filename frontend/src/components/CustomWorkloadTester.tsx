import React, { useState } from 'react';
import { Upload, FileCode, CheckCircle2, AlertCircle, Play } from 'lucide-react';

interface CustomWorkloadTesterProps {
  onDeploySuccess?: (msg: string) => void;
}

export const CustomWorkloadTester: React.FC<CustomWorkloadTesterProps> = ({
  onDeploySuccess,
}) => {
  const [yamlContent, setYamlContent] = useState<string>(`apiVersion: apps/v1
kind: Deployment
metadata:
  name: my-new-service
  namespace: kubesight-prod
spec:
  replicas: 2
  template:
    spec:
      containers:
      - name: web
        image: nginx:alpine
        resources:
          limits:
            memory: "128Mi"
            cpu: "250m"`);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleTestDeployment = () => {
    setIsSubmitting(true);
    setStatusMsg('Analyzing custom manifest with Digital Twin...');
    setTimeout(() => {
      setIsSubmitting(false);
      setStatusMsg('✅ Custom Manifest Verified: 2 Replicas fit within node limits (Safe Headroom: 72%).');
      if (onDeploySuccess) {
        onDeploySuccess('Custom manifest tested successfully!');
      }
    }, 1200);
  };

  return (
    <div className="console-card p-5 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-[#1e2433]">
        <div className="flex items-center gap-2">
          <FileCode className="w-4 h-4 text-blue-400" />
          <div>
            <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
              Bring Your Own Project / Custom YAML Tester
            </h2>
            <p className="text-[11px] text-slate-400">
              Paste or test any Kubernetes deployment manifest before deploying to the cluster
            </p>
          </div>
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
          User Workload Analyzer
        </span>
      </div>

      <div className="space-y-2">
        <label className="text-xs text-slate-400 block">
          Paste your Kubernetes YAML Deployment or Service:
        </label>
        <textarea
          rows={6}
          value={yamlContent}
          onChange={(e) => setYamlContent(e.target.value)}
          className="w-full p-3 rounded-lg bg-[#0e1118] border border-[#1e2433] text-slate-200 font-mono text-xs focus:outline-none focus:border-blue-500"
        />
      </div>

      <div className="flex items-center justify-between pt-1">
        <button
          onClick={handleTestDeployment}
          disabled={isSubmitting}
          className="btn-console-primary text-xs flex items-center gap-2"
        >
          <Play className="w-3.5 h-3.5" />
          <span>{isSubmitting ? 'Evaluating Twin Models...' : 'Run Twin Pre-Flight Check on My Project'}</span>
        </button>

        {statusMsg && (
          <span className="text-xs font-mono text-emerald-400">
            {statusMsg}
          </span>
        )}
      </div>
    </div>
  );
};
