import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Mic,
  MicOff,
  Rocket,
  ScanLine,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { callAiEndpoint, callRpc } from '../lib/api';
import type { CompleteJdlResult, Job } from '../types';

async function fileToAiPayload(
  file: File
): Promise<{ rawText?: string; fileBase64?: string; mimeType?: string }> {
  const isPlainText =
    file.type.startsWith('text/') || /\.(txt|md|csv|rtf)$/i.test(file.name);
  if (isPlainText) {
    return { rawText: await file.text() };
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return {
    fileBase64: btoa(binary),
    mimeType: file.type || 'application/pdf',
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Audio read error.'));
    reader.readAsDataURL(blob);
  });
}

export function LiveAutoStudio({
  onPublished,
  onOpenWizard,
}: {
  onPublished: (job: Job) => void;
  onOpenWizard: (draftJob: Job) => void;
}) {
  const { company, user } = useAuth();
  const { pushToast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<any>(null);
  const speechTextRef = useRef<string>('');
  const accumulatedSpeechRef = useRef<string>('');
  const manualRecordingRef = useRef<boolean>(false);
  const mergeModeRef = useRef<boolean>(false);
  const autoPromptTimerRef = useRef<number | null>(null);

  const [autoMicOnLoad, setAutoMicOnLoad] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('hg_auto_mic') === 'true';
    } catch {
      return false;
    }
  });
  const [autoPublish, setAutoPublish] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanLabel, setScanLabel] = useState('');
  const [quickInput, setQuickInput] = useState('');
  const [missingPopupOpen, setMissingPopupOpen] = useState(false);
  const [missingReply, setMissingReply] = useState('');

  const [jdl, setJdl] = useState<CompleteJdlResult | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [livePublishedJob, setLivePublishedJob] = useState<Job | null>(null);

  useEffect(() => {
    return () => {
      manualRecordingRef.current = false;
      if (autoPromptTimerRef.current) window.clearTimeout(autoPromptTimerRef.current);
      try {
        speechRecRef.current?.stop();
        if (mediaRecorderRef.current?.state !== 'inactive') {
          mediaRecorderRef.current?.stop();
        }
      } catch {
        // Ignore
      }
    };
  }, []);

  const publishJdlNow = async (target: CompleteJdlResult) => {
    setPublishing(true);
    try {
      const res = await callRpc<{ job: Job }>('jobs.publish', {
        title: target.title,
        designation: target.designation,
        hideDesignation: Boolean(target.hideDesignation),
        companyName: target.companyName || company?.name || 'Kestrel Labs',
        hideCompany: Boolean(target.hideCompany),
        function: target.function,
        industry: target.industry,
        employmentType: target.employmentType,
        workMode: target.workMode,
        locations: target.locations,
        openings: target.openings,
        minExp: target.minExp,
        maxExp: target.maxExp,
        minSalary: target.minSalary,
        maxSalary: target.maxSalary,
        hideBudget: Boolean(target.hideBudget),
        education: target.education,
        skills: target.skills,
        description: target.description,
        screeningQuestions: target.screeningQuestions,
        postingType: 'standard',
        consentAccepted: true,
      });
      setLivePublishedJob(res.job);
      pushToast({ title: `Live on dashboard: ${res.job.title}`, variant: 'success' });
      onPublished(res.job);
    } catch (err: any) {
      pushToast({ title: err?.message || 'Publish failed', variant: 'error' });
    } finally {
      setPublishing(false);
    }
  };

  const runAutoJdl = async (payload: {
    rawText?: string;
    fileBase64?: string;
    mimeType?: string;
    audioBase64?: string;
    audioMimeType?: string;
    label: string;
    mergeMode?: boolean;
  }) => {
    setScanning(true);
    setScanLabel(payload.label);
    setLivePublishedJob(null);
    try {
      const res = await callAiEndpoint<{ jdl: CompleteJdlResult; transcript?: string }>(
        '/api/ai/auto-jdl',
        {
          rawText: payload.rawText,
          fileBase64: payload.fileBase64,
          mimeType: payload.mimeType,
          audioBase64: payload.audioBase64,
          audioMimeType: payload.audioMimeType,
          defaultCompanyName: company?.name,
          defaultIndustry: company?.industry,
        }
      );
      if (res.transcript) {
        setQuickInput((prev) =>
          payload.mergeMode && prev.trim()
            ? `${prev.trim()}\n${res.transcript!.trim()}`
            : res.transcript!.trim()
        );
      }
      setJdl(res.jdl);
      const hasMissing =
        Boolean(res.jdl.isUnclearOrRandom) ||
        (Array.isArray(res.jdl.missingFields) && res.jdl.missingFields.length > 0);
      if (hasMissing) {
        setMissingPopupOpen(true);
        pushToast({
          title: 'Missing job details detected — please fill or speak the missed items.',
          variant: 'error',
        });
      } else {
        setMissingPopupOpen(false);
        pushToast({ title: `Role ready: ${res.jdl.title}`, variant: 'success' });
        if (autoPublish) {
          await publishJdlNow(res.jdl);
        }
      }
    } catch (err: any) {
      pushToast({ title: err?.message || 'Scan failed', variant: 'error' });
    } finally {
      setScanning(false);
      setScanLabel('');
    }
  };

  const handleFile = async (file: File) => {
    try {
      const payload = await fileToAiPayload(file);
      await runAutoJdl({ ...payload, label: `Scanning ${file.name}...` });
    } catch (err: any) {
      pushToast({ title: err?.message || 'File read failed', variant: 'error' });
    }
  };

  const stopMic = async () => {
    manualRecordingRef.current = false;
    setIsRecording(false);
    try {
      speechRecRef.current?.stop();
    } catch {
      // Ignore
    }
    speechRecRef.current = null;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
      return;
    }

    const combined = [accumulatedSpeechRef.current.trim(), speechTextRef.current.trim()]
      .filter(Boolean)
      .join('\n')
      .trim();
    if (combined) {
      setQuickInput(combined);
      await runAutoJdl({
        rawText: combined,
        label: 'Building role from voice...',
        mergeMode: mergeModeRef.current,
      });
    } else {
      pushToast({ title: 'No speech captured — speak details then press Stop.', variant: 'warning' });
    }
  };

  const startMic = async (mergeMode = false) => {
    if (isRecording || scanning || manualRecordingRef.current) return;
    manualRecordingRef.current = true;
    mergeModeRef.current = mergeMode;
    speechTextRef.current = '';
    accumulatedSpeechRef.current = mergeMode ? quickInput.trim() : '';

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const startSpeechRec = () => {
      if (!SpeechRec || !manualRecordingRef.current) return;
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = 'en-IN';
        rec.onresult = (event: any) => {
          let text = '';
          for (let i = 0; i < event.results.length; i++) {
            text += event.results[i][0].transcript + ' ';
          }
          speechTextRef.current = text.trim();
          setQuickInput(
            [accumulatedSpeechRef.current, speechTextRef.current].filter(Boolean).join('\n')
          );
        };
        rec.onerror = () => {
          // MediaRecorder fallback continues recording until manual stop
        };
        rec.onend = () => {
          if (speechTextRef.current.trim()) {
            accumulatedSpeechRef.current = [
              accumulatedSpeechRef.current.trim(),
              speechTextRef.current.trim(),
            ]
              .filter(Boolean)
              .join(' ');
            speechTextRef.current = '';
          }
          if (manualRecordingRef.current) {
            startSpeechRec();
          }
        };
        rec.start();
        speechRecRef.current = rec;
      } catch {
        speechRecRef.current = null;
      }
    };
    startSpeechRec();

    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const spoken = [
            accumulatedSpeechRef.current.trim(),
            speechTextRef.current.trim(),
          ]
            .filter(Boolean)
            .join('\n')
            .trim();
          if (spoken) {
            setQuickInput(spoken);
            await runAutoJdl({
              rawText: spoken,
              label: 'Generating professional JD...',
              mergeMode: mergeModeRef.current,
            });
          } else if (audioChunksRef.current.length > 0) {
            const blob = new Blob(audioChunksRef.current, {
              type: recorder.mimeType || 'audio/webm',
            });
            if (blob.size > 200) {
              const audioBase64 = await blobToBase64(blob);
              await runAutoJdl({
                rawText: mergeModeRef.current ? quickInput.trim() : undefined,
                audioBase64,
                audioMimeType: recorder.mimeType || 'audio/webm',
                label: 'Transcribing & creating role...',
                mergeMode: mergeModeRef.current,
              });
            }
          }
        };
        recorder.start(500);
        mediaRecorderRef.current = recorder;
        setIsRecording(true);
        return;
      } catch {
        // Fallback below
      }
    }

    if (speechRecRef.current) {
      setIsRecording(true);
    } else {
      manualRecordingRef.current = false;
      pushToast({ title: 'Mic unavailable — type or drop JD file', variant: 'warning' });
    }
  };

  // Optional auto-start mic when dashboard loads if user enabled it
  useEffect(() => {
    if (autoMicOnLoad && !isRecording && !scanning && !jdl) {
      const t = window.setTimeout(() => {
        startMic();
      }, 450);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoMicOnLoad]);

  const handleQuickPromptChange = (val: string) => {
    setQuickInput(val);
    if (autoPromptTimerRef.current) window.clearTimeout(autoPromptTimerRef.current);
    if (val.trim().length >= 28 && !isRecording) {
      autoPromptTimerRef.current = window.setTimeout(() => {
        runAutoJdl({ rawText: val.trim(), label: 'Auto-building role...' });
      }, 1200);
    }
  };

  const toggleAutoMicPreference = () => {
    const next = !autoMicOnLoad;
    setAutoMicOnLoad(next);
    try {
      window.localStorage.setItem('hg_auto_mic', String(next));
    } catch {
      // Ignore
    }
    if (next && !isRecording) startMic();
  };

  const toDraftJob = (source: CompleteJdlResult): Job => ({
    id: '',
    recruiterId: user?.id || '',
    companyId: company?.id || '',
    title: source.title,
    designation: source.designation,
    hideDesignation: Boolean(source.hideDesignation),
    companyName: source.companyName,
    hideCompany: Boolean(source.hideCompany),
    function: source.function,
    industry: source.industry,
    employmentType: source.employmentType,
    workMode: source.workMode,
    locations: source.locations,
    lat: 12.9716,
    lng: 77.5946,
    openings: source.openings,
    minExp: source.minExp,
    maxExp: source.maxExp,
    minSalary: source.minSalary,
    maxSalary: source.maxSalary,
    hideBudget: Boolean(source.hideBudget),
    education: source.education,
    skills: source.skills,
    description: source.description,
    postingType: 'standard',
    premiumCreditUsed: false,
    screeningQuestions: source.screeningQuestions,
    status: 'draft',
    draftStep: 1,
    consentAccepted: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) handleFile(f);
      }}
      className={`relative overflow-hidden rounded-[12px] fancy-card-glow p-5 space-y-4 ${
        isDragging ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)]/30' : ''
      }`}
    >
      {scanning && <div className="ai-scan-beam" aria-hidden="true" />}

      {/* Compact Auto Controls Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[6px] fancy-gradient-btn flex items-center justify-center shrink-0">
            <ScanLine className="w-4 h-4" />
          </div>
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-widest text-[var(--hg-accent)] font-semibold">
              Smart Role Creator
            </p>
            <h2 className="font-serif-display text-lg font-semibold text-[var(--hg-fg)] leading-tight">
              Voice, Document &amp; Prompt Intake
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleAutoMicPreference}
            className={`px-2.5 py-1.5 rounded-[4px] border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              autoMicOnLoad
                ? 'border-[var(--hg-accent-2)] bg-[var(--hg-accent-2-soft)] text-[var(--hg-accent-2)]'
                : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)]'
            }`}
          >
            Auto-Mic: {autoMicOnLoad ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => setAutoPublish((v) => !v)}
            className={`px-2.5 py-1.5 rounded-[4px] border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              autoPublish
                ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)] text-[var(--hg-accent)]'
                : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)]'
            }`}
          >
            Auto-Publish: {autoPublish ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Unified Live Input Strip: Auto-Mic + Drop/Scan + Quick Prompt */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
        <button
          type="button"
          onClick={() => (isRecording ? void stopMic() : void startMic(false))}
          disabled={scanning}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[6px] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-all ${
            isRecording
              ? 'bg-[var(--hg-danger)] text-white shadow-md'
              : 'fancy-gradient-btn'
          }`}
        >
          {isRecording ? (
            <>
              <span className="inline-flex items-center gap-0.5 h-3.5">
                <span className="w-0.5 h-3 bg-white rounded-full mic-wave-bar" />
                <span className="w-0.5 h-4 bg-white rounded-full mic-wave-bar" style={{ animationDelay: '150ms' }} />
                <span className="w-0.5 h-2.5 bg-white rounded-full mic-wave-bar" style={{ animationDelay: '300ms' }} />
              </span>
              <MicOff className="w-3.5 h-3.5" />
              <span>Stop &amp; Build JD</span>
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5" />
              <span>Speak Role</span>
            </>
          )}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,.rtf,.png,.jpg,.jpeg,.webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          disabled={scanning}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
          <span>Scan JD File</span>
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (quickInput.trim()) {
              if (autoPromptTimerRef.current) window.clearTimeout(autoPromptTimerRef.current);
              runAutoJdl({ rawText: quickInput.trim(), label: 'Creating role...' });
            }
          }}
          className="flex-1 flex items-center gap-2"
        >
          <input
            type="text"
            value={quickInput}
            onChange={(e) => handleQuickPromptChange(e.target.value)}
            placeholder="e.g. Senior React & Node Engineer, Bengaluru Hybrid, 28-40 LPA..."
            className="flex-1 px-3.5 py-2.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] focus:border-[var(--hg-accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={scanning || !quickInput.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[6px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{scanning ? 'Creating...' : 'Create Role'}</span>
          </button>
        </form>
      </div>

      {scanning && (
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--hg-accent)]">
          <ScanLine className="w-4 h-4 animate-pulse shrink-0" />
          <span>{scanLabel || 'Scanning & drafting role details...'}</span>
        </div>
      )}

      {/* Live Generated Role Preview & Instant Publish Card */}
      {jdl && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-[10px] border border-[var(--hg-accent)]/50 bg-[var(--hg-bg)] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hg-border)] pb-3">
            <div className="space-y-1 flex-1 min-w-[220px]">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular text-[var(--hg-accent)]">
                <FileText className="w-3.5 h-3.5" />
                <span>Role Ready</span>
                <span aria-hidden="true">·</span>
                <span>{jdl.workMode}</span>
                <span aria-hidden="true">·</span>
                <span>{jdl.minExp}–{jdl.maxExp} yrs</span>
                <span aria-hidden="true">·</span>
                <span>{jdl.hideBudget ? 'Budget Hidden' : `₹${jdl.minSalary}–${jdl.maxSalary} LPA`}</span>
              </div>
              <input
                type="text"
                value={jdl.title}
                onChange={(e) => setJdl({ ...jdl, title: e.target.value })}
                className="w-full font-serif-display text-lg font-semibold bg-transparent border-b border-transparent focus:border-[var(--hg-accent)] focus:outline-none"
              />
              <p className="text-xs text-[var(--hg-muted-fg)]">
                {jdl.hideCompany ? 'Confidential Company' : jdl.companyName}
                {jdl.hideDesignation ? ' · Designation Hidden' : jdl.designation ? ` · ${jdl.designation}` : ''}
                {jdl.locations.length > 0 ? ` · ${jdl.locations.join(', ')}` : ''} · {jdl.screeningQuestions.length} screening Qs
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenWizard(toDraftJob(jdl))}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs font-semibold hover:border-[var(--hg-accent)] cursor-pointer whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Full Editor</span>
              </button>
              <button
                type="button"
                disabled={publishing || Boolean(jdl.isUnclearOrRandom) || (jdl.missingFields?.length || 0) > 0}
                onClick={() => publishJdlNow(jdl)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>{publishing ? 'Publishing...' : 'Publish Live'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {jdl.skills.map((s) => (
              <span
                key={s}
                className="px-2 py-0.5 rounded-[3px] bg-[var(--hg-primary-soft)] text-[var(--hg-primary)] text-[11px] font-semibold"
              >
                {s}
              </span>
            ))}
          </div>

          <textarea
            rows={5}
            value={jdl.description}
            onChange={(e) => setJdl({ ...jdl, description: e.target.value })}
            className="w-full px-3 py-2 text-xs leading-relaxed rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] focus:border-[var(--hg-accent)] focus:outline-none"
          />

          {livePublishedJob && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] bg-[var(--hg-success-soft)] text-[var(--hg-success)] text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Live in Dashboard & Candidate Feed
              </span>
              <span className="font-mono-tabular text-[11px]">{livePublishedJob.locations.join(', ')}</span>
            </div>
          )}
        </motion.div>
      )}

      {missingPopupOpen && jdl && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55"
        >
          <div className="w-full max-w-lg rounded-[10px] border-2 border-[var(--hg-danger)] bg-[var(--hg-surface)] shadow-float overflow-hidden">
            <div className="bg-[var(--hg-danger)] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <h3 className="font-serif-display text-lg font-semibold">
                  You Have Missed Information
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMissingPopupOpen(false)}
                aria-label="Close popup"
                className="p-1 rounded-[3px] hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm font-medium text-[var(--hg-fg)]">
                {jdl.missingMessage ||
                  'You have missed some required job details. Please tell me about this by speaking or typing below.'}
              </p>
              {jdl.missingFields?.length > 0 && (
                <div className="rounded-[8px] border border-[var(--hg-danger)]/40 bg-[var(--hg-danger-soft)] p-3 space-y-1 text-xs">
                  {jdl.missingFields.map((f) => (
                    <p key={f} className="font-semibold text-[var(--hg-danger)]">
                      • Missed: {f}
                    </p>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={missingReply}
                  onChange={(e) => setMissingReply(e.target.value)}
                  placeholder="Type missing details (e.g. Location Bengaluru Hybrid, 3-5 yrs, hide budget)..."
                  className="flex-1 px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
                <button
                  type="button"
                  disabled={scanning || !missingReply.trim()}
                  onClick={async () => {
                    const combined = [quickInput.trim(), missingReply.trim()]
                      .filter(Boolean)
                      .join('\n');
                    setQuickInput(combined);
                    setMissingReply('');
                    await runAutoJdl({
                      rawText: combined,
                      label: 'Updating role details...',
                      mergeMode: true,
                    });
                  }}
                  className="px-3.5 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  Apply
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--hg-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setMissingPopupOpen(false);
                    onOpenWizard(toDraftJob(jdl));
                  }}
                  className="px-4 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
                >
                  Open Full Editor
                </button>
                {!isRecording ? (
                  <button
                    type="button"
                    disabled={scanning}
                    onClick={() => void startMic(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-danger)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    Speak Missing Details
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void stopMic()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
                  >
                    <MicOff className="w-3.5 h-3.5" />
                    Stop &amp; Update Role
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </motion.section>
  );
}
