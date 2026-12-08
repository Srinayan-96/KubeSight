/**
 * App.tsx — Single 6-step linear flow orchestrator.
 *
 * Steps:
 *  1. Enter Platform (landing)
 *  2. Add YAML  ─┐
 *  3. Create Sandbox  ├─ Step2to4Pipeline (shared state)
 *  4. Resilience Tests ─┘
 *  5. What-If Simulator  (seeded from Step 4 measurements)
 *  6. Recommendations    (driven by Step 4 measurements + Step 5 simulation)
 *
 * When a sandbox namespace is active (Steps 3–6) the layout becomes two columns:
 *   left: main step content (scrollable)
 *   right: SandboxRightPanel — live pod visualization + terminal (Phase 3)
 */
import { useState, useEffect } from 'react';
import { Server, CheckCircle, AlertTriangle } from 'lucide-react';

import { StepperNav }           from './components/StepperNav';
import { Step1Landing }         from './components/Step1Landing';
import { Step2to4Pipeline }     from './components/Step2to4Pipeline';
import { Step5WhatIf }          from './components/Step5WhatIf';
import { Step6Recommendations } from './components/Step6Recommendations';
import { SandboxRightPanel }    from './components/SandboxRightPanel';

import { apiClient }            from './services/apiClient';
import type { SimulationPrediction } from './types';
import type { SandboxMeasurements } from './components/Step2to4Pipeline';

// ─── App ─────────────────────────────────────────────────────────────────────

export function App() {
  // ── Global state ──────────────────────────────────────────────────────────
  const [currentStep, setCurrentStep]       = useState<number>(1);
  const [maxReachedStep, setMaxReachedStep] = useState<number>(1);

  // Backend status
  const [isBackendConnected, setIsBackendConnected] = useState<boolean | null>(null);

  // Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Data flowing between steps
  const [sandboxNamespace, setSandboxNamespace]   = useState<string | null>(null);
  const [measurements, setMeasurements]           = useState<SandboxMeasurements | null>(null);
  const [simulation, setSimulation]               = useState<SimulationPrediction | null>(null);

  // Internal substep for the pipeline (2 | 3 | 4)
  const [pipelineSubstep, setPipelineSubstep] = useState<2 | 3 | 4>(2);

  // ── Backend health check ───────────────────────────────────────────────────
  useEffect(() => {
    apiClient.checkHealth().then(setIsBackendConnected);
    // Re-check every 30s
    const id = setInterval(() => apiClient.checkHealth().then(setIsBackendConnected), 30_000);
    return () => clearInterval(id);
  }, []);

  // ── Toast ──────────────────────────────────────────────────────────────────
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // ── Navigation helpers ─────────────────────────────────────────────────────
  const goToStep = (step: number) => {
    setCurrentStep(step);
    if (step > maxReachedStep) setMaxReachedStep(step);
  };

  const handleStart = () => goToStep(2);

  // ── Pipeline callbacks ────────────────────────────────────────────────────
  const handleSandboxCreated = (ns: string) => {
    setSandboxNamespace(ns);
    // Advance stepper to step 3 when sandbox is created
    goToStep(3);
    showToast(`Sandbox "${ns}" created on Minikube`);
  };

  // When pipeline's internal substep changes, keep the top stepper in sync.
  const handlePipelineSubstepChange = (s: 2 | 3 | 4) => {
    setPipelineSubstep(s);
    // Map internal substep to top-level step so the stepper bubble reflects it
    goToStep(s);
  };

  const handleTestComplete = (m: SandboxMeasurements) => {
    setMeasurements(m);
    goToStep(5);
  };

  const handleSandboxDestroyed = () => {
    setSandboxNamespace(null);
    setMeasurements(null);
    setSimulation(null);
    // Don't reset maxReachedStep — user can still navigate forward after re-deploying
    // Only go back to step 2 if currently past step 4
    if (currentStep > 4) goToStep(2);
  };

  const handleProceedToReport = (pred: SimulationPrediction | null) => {
    setSimulation(pred);
    goToStep(6);
  };

  const handleStartOver = () => {
    setSandboxNamespace(null);
    setMeasurements(null);
    setSimulation(null);
    setPipelineSubstep(2);
    setCurrentStep(1);
    setMaxReachedStep(1);
  };

  // Verify-in-sandbox callback from Step 5: go back to Step 4 and trigger a test
  // The pipeline manages its own test state; this just navigates back.
  const handleVerifyInSandbox = () => {
    goToStep(4);
    setPipelineSubstep(4);
    showToast('Navigate to Step 4 and re-run the test with your chosen parameters.');
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  // Show right panel whenever a sandbox is active (steps 3–6)
  const showRightPanel = sandboxNamespace !== null && currentStep >= 3;

  return (
    <div className="flex flex-col h-screen overflow-hidden console-bg text-slate-100 font-sans">

      {/* ── Toast ── */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#141824] text-white border border-[#2b354d] shadow-lg text-xs font-medium">
          <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          {toastMessage}
        </div>
      )}

      {/* ── Top brand header ── */}
      <header className="flex items-center justify-between px-6 py-3 flex-shrink-0 border-b border-[#1a202c] bg-[#0d1017]">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-blue-600 text-white shadow-sm">
            <Server className="w-3.5 h-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-white">KubeSight</span>
          <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
            k8s
          </span>
          <span className="text-slate-600 text-xs">/</span>
          <span className="text-xs text-slate-400">Cluster Reliability Twin</span>
        </div>

        <div className="flex items-center gap-3">
          {sandboxNamespace && (
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-teal-500/10 text-teal-400 border border-teal-500/20">
              sandbox: {sandboxNamespace}
            </span>
          )}
          {isBackendConnected === true && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              FastAPI :8000
            </span>
          )}
          {isBackendConnected === false && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20">
              <AlertTriangle className="w-3 h-3" />
              Backend Offline
            </span>
          )}
        </div>
      </header>

      {/* ── Stepper nav (hidden on step 1) ── */}
      {currentStep > 1 && (
        <StepperNav
          currentStep={currentStep}
          maxReachedStep={maxReachedStep}
          onNavigate={(step) => setCurrentStep(step)}
        />
      )}

      {/* ── Body: main content + optional right panel ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* Left: main step content */}
        <main className="flex-1 overflow-y-auto">
          <div className={showRightPanel ? 'px-5 py-5' : 'max-w-4xl mx-auto px-6 py-6'}>

            {/* Step 1 */}
            {currentStep === 1 && (
              <Step1Landing
                isBackendConnected={isBackendConnected}
                onStart={handleStart}
              />
            )}

            {/*
              Steps 2–4 pipeline: always rendered (never unmounted) once currentStep >= 2.
              Hidden via CSS when not active so its state (YAML, deployed namespace,
              test results) survives navigation to Steps 5 and 6 and back.
              This means the user can go to Step 5, then navigate back to Step 2,
              edit the YAML, and re-deploy without losing anything.
            */}
            {currentStep >= 2 && (
              <div style={{ display: currentStep >= 2 && currentStep <= 4 ? 'block' : 'none' }}>
                <Step2to4Pipeline
                  currentSubstep={pipelineSubstep}
                  onSubstepChange={handlePipelineSubstepChange}
                  onTestComplete={handleTestComplete}
                  onSandboxDestroyed={handleSandboxDestroyed}
                  onSandboxCreated={handleSandboxCreated}
                />
              </div>
            )}

            {/* Step 5 */}
            {currentStep === 5 && measurements && (
              <Step5WhatIf
                measurements={measurements}
                onProceedToReport={handleProceedToReport}
                onVerifyInSandbox={handleVerifyInSandbox}
              />
            )}
            {currentStep === 5 && !measurements && (
              <div className="p-6 text-sm text-slate-400 text-center">
                No measurements available. Please complete Steps 2–4 first.{' '}
                <button onClick={() => goToStep(2)} className="text-blue-400 underline">Go to Step 2</button>
              </div>
            )}

            {/* Step 6 */}
            {currentStep === 6 && measurements && (
              <Step6Recommendations
                measurements={measurements}
                simulation={simulation}
                onStartOver={handleStartOver}
              />
            )}
            {currentStep === 6 && !measurements && (
              <div className="p-6 text-sm text-slate-400 text-center">
                No measurements available. Please complete Steps 2–4 first.{' '}
                <button onClick={() => goToStep(2)} className="text-blue-400 underline">Go to Step 2</button>
              </div>
            )}

          </div>
        </main>

        {/* Right panel: live sandbox visualization (Steps 3–6) */}
        {showRightPanel && (
          <div
            className="flex-shrink-0 overflow-hidden"
            style={{ width: 320 }}
          >
            <SandboxRightPanel
              namespace={sandboxNamespace}
              onClose={() => {
                /* user can dismiss — sandbox stays alive, panel just hides */
                setSandboxNamespace(null);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
