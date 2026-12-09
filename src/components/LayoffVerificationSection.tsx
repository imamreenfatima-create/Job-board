import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileCheck2,
  FileText,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { callRpc } from '../lib/api';
import { computeCandidateTrustScore } from '../lib/trustScore';
import { useToast } from '../context/ToastContext';
import { MatchRing } from './ui/EditorialPrimitives';
import type { CandidateProfile } from '../types';

type VerificationTab = 'upload' | 'camera' | 'placeholder';

const MAX_DATA_URL_LEN = 2_600_000;

function isSafePreviewImageUrl(url?: string): boolean {
  return Boolean(url && /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(url));
}

function isSafePdfDataUrl(url?: string): boolean {
  return Boolean(url && /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(url));
}

async function compressImageFileToDataUrl(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });

  if (rawUrl.length <= MAX_DATA_URL_LEN && !file.type.startsWith('image/')) {
    return rawUrl;
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('PDF exceeds 1.8 MB limit. Please upload a smaller PDF or image.');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode selected image.'));
    el.src = rawUrl;
  });

  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

function generatePlaceholderSeveranceDataUrl(params: {
  fullName: string;
  previousMnc: string;
  lastWorkingDay: string;
}): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 680;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean paper background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle border frame
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);

  // Header band
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(28, 28, canvas.width - 56, 92);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px sans-serif';
  const employerLabel = (params.previousMnc || 'GLOBAL ENTERPRISE MNC').toUpperCase();
  ctx.fillText(employerLabel, 64, 78);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '15px monospace';
  ctx.fillText('HUMAN RESOURCES · SEPARATION & SEVERANCE NOTICE (REDACTED)', 64, 104);

  // Document reference
  ctx.fillStyle = '#334155';
  ctx.font = '14px monospace';
  const docRef = `REF: HR-SEP-${new Date().getFullYear()}-${String(
    Math.abs(params.fullName.length * 137 + 409)
  ).slice(0, 4)}`;
  ctx.fillText(docRef, 64, 162);
  ctx.fillText(`ISSUED: ${new Date().toISOString().slice(0, 10)}`, 640, 162);

  // Divider
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 184);
  ctx.lineTo(canvas.width - 64, 184);
  ctx.stroke();

  // Body details
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Notice of Position Elimination & Severance Eligibility', 64, 226);

  ctx.fillStyle = '#1E293B';
  ctx.font = '17px sans-serif';
  const lines = [
    `Employee Name: ${params.fullName || 'Candidate'}`,
    `Former Employer: ${params.previousMnc || 'MNC Technology Group'}`,
    `Last Working Day (LWD): ${params.lastWorkingDay || new Date().toISOString().slice(0, 10)}`,
    'Separation Category: Involuntary Workforce Restructuring (Non-Performance)',
    'Release Status: Cleared for immediate external employment',
  ];
  lines.forEach((line, i) => {
    ctx.fillText(line, 64, 274 + i * 38);
  });

  // Redacted compensation block
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(64, 474, canvas.width - 128, 74);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(280, 496, 220, 20);
  ctx.fillStyle = '#475569';
  ctx.font = '14px monospace';
  ctx.fillText('SEVERANCE PACKAGE AMOUNT:', 82, 511);
  ctx.fillText('[REDACTED FOR RECRUITER PRIVACY]', 520, 511);

  // Footer stamp
  ctx.strokeStyle = '#047857';
  ctx.lineWidth = 3;
  ctx.strokeRect(64, 574, 340, 48);
  ctx.fillStyle = '#047857';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('SAMPLE PLACEHOLDER · REDACTED', 82, 604);

  ctx.fillStyle = '#64748B';
  ctx.font = '13px sans-serif';
  ctx.fillText('Generated on Hirexo for verification preview', 610, 604);

  return canvas.toDataURL('image/png');
}

export function LayoffVerificationSection({
  profile,
  onProfileUpdated,
}: {
  profile: CandidateProfile;
  onProfileUpdated: (next: CandidateProfile) => void;
}) {
  const { pushToast } = useToast();
  const [activeTab, setActiveTab] = useState<VerificationTab>('upload');
  const [previousMnc, setPreviousMnc] = useState(profile.previousMnc || '');
  const [lastWorkingDay, setLastWorkingDay] = useState(profile.lastWorkingDay || '');
  const [stagedDocName, setStagedDocName] = useState('');
  const [stagedDocDataUrl, setStagedDocDataUrl] = useState('');
  const [stagedSource, setStagedSource] = useState<'upload' | 'camera' | 'placeholder' | ''>('');
  const [submitting, setSubmitting] = useState(false);

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    setPreviousMnc(profile.previousMnc || '');
    setLastWorkingDay(profile.lastWorkingDay || '');
  }, [profile.previousMnc, profile.lastWorkingDay]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'camera') {
      stopCamera();
    }
  }, [activeTab]);

  const trust = computeCandidateTrustScore(profile);
  const hasSavedDoc =
    profile.severanceDocStatus === 'document_uploaded' ||
    profile.severanceDocStatus === 'verified';
  const isSelfConfirmed = profile.severanceDocStatus === 'self_confirmed';

  const handleStartCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera capture is not supported in this browser context. Use File Upload or Generate Sample Placeholder.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err: any) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission was declined. Allow camera access or use File Upload / Generated Placeholder.'
          : 'Could not open device camera. Try File Upload or Generated Placeholder instead.'
      );
    }
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      pushToast({ title: 'Camera preview is still initializing', variant: 'warning' });
      return;
    }
    const maxW = 1280;
    const scale = Math.min(1, maxW / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    setStagedDocDataUrl(dataUrl);
    setStagedDocName(`camera-severance-${new Date().toISOString().slice(0, 10)}.jpg`);
    setStagedSource('camera');
    stopCamera();
    pushToast({ title: 'Document photo captured — review and confirm below', variant: 'success' });
  };

  const handleFileSelected = async (file: File) => {
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      if (dataUrl.length > MAX_DATA_URL_LEN) {
        pushToast({
          title: 'File is too large after compression. Choose a file under 1.8 MB.',
          variant: 'error',
        });
        return;
      }
      setStagedDocDataUrl(dataUrl);
      setStagedDocName(file.name);
      setStagedSource('upload');
      pushToast({ title: `Attached ${file.name}`, variant: 'info' });
    } catch (err: any) {
      pushToast({ title: err?.message || 'Could not read document', variant: 'error' });
    }
  };

  const handleGeneratePlaceholder = () => {
    const dataUrl = generatePlaceholderSeveranceDataUrl({
      fullName: profile.fullName,
      previousMnc: previousMnc.trim() || profile.previousMnc || 'Global MNC',
      lastWorkingDay: lastWorkingDay || profile.lastWorkingDay,
    });
    if (!dataUrl) {
      pushToast({ title: 'Could not generate preview document', variant: 'error' });
      return;
    }
    const slug = (previousMnc.trim() || profile.previousMnc || 'mnc')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    setStagedDocDataUrl(dataUrl);
    setStagedDocName(`${slug}-severance-placeholder.png`);
    setStagedSource('placeholder');
    pushToast({
      title: 'Generated redacted severance notice placeholder',
      description: 'Review the preview below and click Submit Verification to boost your Trust Score.',
      variant: 'success',
    });
  };

  const submitVerification = async (
    mode: 'upload' | 'camera' | 'placeholder' | 'attestation'
  ) => {
    setSubmitting(true);
    try {
      const res = await callRpc<{ profile: CandidateProfile }>(
        'profile.submitLayoffVerification',
        {
          mode,
          docName:
            mode === 'attestation'
              ? `${previousMnc.trim() || 'MNC'} Severance Self-Confirmation`
              : stagedDocName,
          docDataUrl: mode === 'attestation' ? '' : stagedDocDataUrl,
          previousMnc: previousMnc.trim(),
          lastWorkingDay,
        }
      );
      onProfileUpdated(res.profile);
      setStagedDocDataUrl('');
      setStagedDocName('');
      setStagedSource('');
      const updatedTrust = computeCandidateTrustScore(res.profile);
      pushToast({
        title:
          mode === 'attestation'
            ? `Severance status confirmed · Trust Score ${updatedTrust.score}/100`
            : `Severance documentation verified · Trust Score ${updatedTrust.score}/100`,
        variant: 'success',
      });
    } catch (err: any) {
      pushToast({ title: err?.message || 'Verification failed', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveDocument = async () => {
    setSubmitting(true);
    try {
      const res = await callRpc<{ profile: CandidateProfile }>(
        'profile.removeLayoffVerification',
        {}
      );
      onProfileUpdated(res.profile);
      setStagedDocDataUrl('');
      setStagedDocName('');
      setStagedSource('');
      pushToast({ title: 'Severance verification cleared', variant: 'info' });
    } catch (err: any) {
      pushToast({ title: err?.message || 'Could not clear document', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const activePreviewUrl = stagedDocDataUrl || profile.severanceDocDataUrl || '';
  const activePreviewName = stagedDocName || profile.severanceDocName || '';

  return (
    <section
      aria-labelledby="layoff-verification-heading"
      className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-6"
    >
      {/* Top Header + Live Trust Score */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 border-b border-[var(--hg-border)] pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--hg-muted-fg)]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--hg-accent)]">
              <ShieldCheck className="w-4 h-4" />
              Layoff Verification
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular font-semibold text-[var(--hg-fg)]">
              {trust.tier}
            </span>
            {profile.severanceVerifiedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  Updated {new Date(profile.severanceVerifiedAt).toLocaleDateString()}
                </span>
              </>
            )}
          </div>
          <h2
            id="layoff-verification-heading"
            className="font-serif-display text-xl sm:text-2xl font-semibold text-[var(--hg-fg)]"
          >
            Severance Documentation &amp; Trust Score
          </h2>
          <p className="text-xs text-[var(--hg-muted-fg)] max-w-2xl leading-relaxed">
            Upload a redacted severance or separation letter, capture one with your camera,
            generate a redacted sample document, or confirm your layoff notice to boost recruiter
            confidence.
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <MatchRing percentage={trust.score} size={68} strokeWidth={5} label="Trust Score" />
          <div className="space-y-0.5 text-xs">
            <p className="font-mono-tabular text-lg font-semibold text-[var(--hg-fg)]">
              {trust.score} / 100
            </p>
            <p className="text-[11px] text-[var(--hg-muted-fg)]">
              {hasSavedDoc
                ? 'Full document bonus active (+40 pts)'
                : isSelfConfirmed
                ? 'Self-confirmed (+20 pts · +20 more with doc)'
                : 'Attach or confirm for +20 to +40 pts'}
            </p>
          </div>
        </div>
      </div>

      {/* Main Split: Signals Breakdown + Submission Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Transparent Trust Score Breakdown */}
        <div className="lg:col-span-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
            Trust Score Breakdown
          </h3>
          <div className="divide-y divide-[var(--hg-border)] border border-[var(--hg-border)] rounded-[8px] bg-[var(--hg-bg)]">
            {trust.signals.map((sig) => (
              <div
                key={sig.id}
                className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-2 min-w-0">
                  {sig.verified ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--hg-success)] mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-[var(--hg-muted-fg)] mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--hg-fg)]">{sig.label}</p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)] truncate">{sig.detail}</p>
                  </div>
                </div>
                <span
                  className={`font-mono-tabular font-semibold shrink-0 ${
                    sig.points > 0 ? 'text-[var(--hg-success)]' : 'text-[var(--hg-muted-fg)]'
                  }`}
                >
                  +{sig.points}/{sig.maxPoints}
                </span>
              </div>
            ))}
          </div>

          {/* Currently Verified State Summary */}
          {(hasSavedDoc || isSelfConfirmed) && (
            <div className="rounded-[8px] border border-[var(--hg-success)]/40 bg-[var(--hg-success-soft)]/40 p-3.5 flex items-start justify-between gap-3 text-xs">
              <div className="space-y-0.5 min-w-0">
                <p className="font-semibold text-[var(--hg-fg)] flex items-center gap-1.5">
                  <FileCheck2 className="w-4 h-4 text-[var(--hg-success)] shrink-0" />
                  <span className="truncate">
                    {activePreviewName || 'Severance Verification Active'}
                  </span>
                </p>
                <p className="text-[11px] text-[var(--hg-muted-fg)] font-mono-tabular">
                  Source: {profile.severanceDocSource || 'verified'} ·{' '}
                  {hasSavedDoc ? 'Document Attached' : 'Self-Confirmed'}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={handleRemoveDocument}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[11px] font-semibold text-[var(--hg-danger)] hover:border-[var(--hg-danger)] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Right: Upload / Camera / Generated Placeholder + Confirm */}
        <div className="lg:col-span-7 space-y-4">
          {/* Context fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="verify-mnc-input"
                className="block text-xs font-semibold text-[var(--hg-fg)] mb-1"
              >
                Previous MNC Employer
              </label>
              <input
                id="verify-mnc-input"
                type="text"
                value={previousMnc}
                onChange={(e) => setPreviousMnc(e.target.value)}
                placeholder="e.g. Microsoft, Amazon, Stripe"
                className="w-full px-3 py-2 text-xs rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
            <div>
              <label
                htmlFor="verify-lwd-input"
                className="block text-xs font-semibold text-[var(--hg-fg)] mb-1"
              >
                Last Working Day on Notice
              </label>
              <input
                id="verify-lwd-input"
                type="date"
                value={lastWorkingDay}
                onChange={(e) => setLastWorkingDay(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
              />
            </div>
          </div>

          {/* Mode Selector Tabs */}
          <div
            role="tablist"
            aria-label="Severance document upload method"
            className="flex flex-wrap items-center gap-1 p-1 rounded-[6px] bg-[var(--hg-muted)]"
          >
            {(
              [
                { id: 'upload', label: 'Upload File', Icon: Upload },
                { id: 'camera', label: 'Camera Capture', Icon: Camera },
                { id: 'placeholder', label: 'Generated Placeholder', Icon: Sparkles },
              ] as const
            ).map(({ id, label, Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={selected}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[4px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                      : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Panel */}
          <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 space-y-4">
            {activeTab === 'upload' && (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelected(f);
                    e.target.value = '';
                  }}
                />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-[var(--hg-fg)]">
                      Upload redacted severance letter or layoff email
                    </p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)]">
                      Supports PNG, JPG, WEBP, or PDF (max 1.8 MB). Redact personal bank/tax IDs.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Choose Document
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'camera' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs">
                    <p className="font-semibold text-[var(--hg-fg)]">
                      Capture paper letter or screen notice via camera
                    </p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)]">
                      Frame your notice clearly and click Capture Document Photo.
                    </p>
                  </div>
                  {!cameraActive ? (
                    <button
                      type="button"
                      onClick={handleStartCamera}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold hover:bg-[var(--hg-primary-hover)] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Open Camera
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCaptureCameraFrame}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Capture Document Photo
                      </button>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="px-3 py-2 rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Stop
                      </button>
                    </div>
                  )}
                </div>

                {cameraError && (
                  <p className="text-xs text-[var(--hg-warning)] font-medium">{cameraError}</p>
                )}

                {cameraActive && (
                  <div className="rounded-[6px] overflow-hidden border border-[var(--hg-border)] bg-black">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full max-h-64 object-contain"
                    />
                  </div>
                )}
              </div>
            )}

            {activeTab === 'placeholder' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <p className="font-semibold text-[var(--hg-fg)]">
                    Generate a redacted severance notice placeholder
                  </p>
                  <p className="text-[11px] text-[var(--hg-muted-fg)]">
                    Creates a clean sample separation notice using your profile name, MNC employer,
                    and Last Working Day to preview and test verification.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGeneratePlaceholder}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--hg-primary)]" />
                  Generate Sample Notice
                </button>
              </div>
            )}

            {/* Staged or Saved Document Preview */}
            {activePreviewUrl && (
              <div className="pt-3 border-t border-[var(--hg-border)] space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--hg-fg)] truncate">
                    {stagedDocDataUrl ? `Ready to submit: ${activePreviewName}` : `On file: ${activePreviewName}`}
                  </span>
                  {stagedDocDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setStagedDocDataUrl('');
                        setStagedDocName('');
                        setStagedSource('');
                      }}
                      className="text-[11px] font-semibold text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer whitespace-nowrap"
                    >
                      Discard Draft
                    </button>
                  )}
                </div>

                {isSafePreviewImageUrl(activePreviewUrl) ? (
                  <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-2">
                    <img
                      src={activePreviewUrl}
                      alt={activePreviewName || 'Severance document preview'}
                      className="max-h-56 w-auto mx-auto object-contain rounded-[4px]"
                    />
                  </div>
                ) : isSafePdfDataUrl(activePreviewUrl) ? (
                  <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] px-3.5 py-3 flex items-center gap-2.5 text-xs">
                    <FileText className="w-5 h-5 text-[var(--hg-primary)] shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{activePreviewName}</p>
                      <p className="text-[11px] text-[var(--hg-muted-fg)]">
                        PDF severance document attached
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitVerification('attestation')}
              className="px-4 py-2 rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-primary)] text-xs font-semibold text-[var(--hg-fg)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Confirm Severance Status (+20 pts)
            </button>

            <button
              type="button"
              disabled={submitting || !stagedDocDataUrl || !stagedSource}
              onClick={() => {
                if (stagedSource) submitVerification(stagedSource);
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-[5px] fancy-gradient-btn text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {submitting ? 'Verifying...' : 'Submit Document & Boost Score (+40 pts)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
