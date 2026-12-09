import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CalendarClock,
  Check,
  CheckCircle2,
  FileText,
  GraduationCap,
  Layers,
  ScanLine,
  Upload,
  X,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { callAiEndpoint } from '../lib/api';
import { MicTranscribeButton } from './MicTranscribeButton';
import type { ParsedResumeResult } from '../types';

export interface ResumeApplyOptions {
  mode: 'merge' | 'replace';
  includeIdentity: boolean;
  includeSummary: boolean;
  includeNoticePeriod: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function inferMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.rtf')) return 'application/rtf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

export function ResumeParserPanel({
  onApplyParsed,
  onSwitchManual,
}: {
  onApplyParsed: (parsed: ParsedResumeResult, options: ResumeApplyOptions) => void;
  onSwitchManual?: () => void;
}) {
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const lastScannedTextRef = useRef<string>('');

  const [inputMode, setInputMode] = useState<'document' | 'text'>('document');
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    size: number;
    mimeType: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [parsedResult, setParsedResult] = useState<ParsedResumeResult | null>(null);
  const [appliedBanner, setAppliedBanner] = useState('');

  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [selectedExpIndices, setSelectedExpIndices] = useState<number[]>([]);
  const [selectedEduIndices, setSelectedEduIndices] = useState<number[]>([]);
  const [selectedProjIndices, setSelectedProjIndices] = useState<number[]>([]);
  const [includeIdentity, setIncludeIdentity] = useState(true);
  const [includeSummary, setIncludeSummary] = useState(true);
  const [includeNoticePeriod, setIncludeNoticePeriod] = useState(true);
  const [applyMode, setApplyMode] = useState<'merge' | 'replace'>('merge');

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const hasNoticeInfo = (parsed: ParsedResumeResult) =>
    parsed.noticePeriodDays?.confidence > 0 ||
    parsed.servingNotice?.confidence > 0 ||
    Boolean(parsed.noticeSummary?.value) ||
    Boolean(parsed.lastWorkingDay?.value);

  const applyAndSelectResult = (parsed: ParsedResumeResult) => {
    setParsedResult(parsed);
    setSelectedSkills(parsed.skills.value);
    setSelectedExpIndices(parsed.experience.value.map((_, i) => i));
    setSelectedEduIndices(parsed.education.value.map((_, i) => i));
    setSelectedProjIndices(parsed.projects.value.map((_, i) => i));
    setIncludeIdentity(true);
    setIncludeSummary(true);
    const detectedNotice = hasNoticeInfo(parsed);
    setIncludeNoticePeriod(detectedNotice);

    // Auto-populate immediately
    onApplyParsed(parsed, {
      mode: applyMode,
      includeIdentity: true,
      includeSummary: true,
      includeNoticePeriod: detectedNotice,
    });

    const noticeLabel = detectedNotice
      ? ` · ${
          parsed.noticePeriodDays.value === 0
            ? 'Immediate'
            : `${parsed.noticePeriodDays.value}d notice`
        }`
      : '';

    setAppliedBanner(
      `Synced ${parsed.skills.value.length} skills · ${parsed.experience.value.length} roles${noticeLabel}`
    );
    pushToast({
      title: `Scanned ${parsed.skills.value.length} skills & ${parsed.experience.value.length} roles${noticeLabel}`,
      variant: 'success',
    });
  };

  const runFileParse = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setParseError('Max 5 MB file size.');
      return;
    }
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.doc') && !lower.endsWith('.docx')) {
      setParseError('Save .doc as PDF/DOCX or paste text.');
      return;
    }

    const mimeType = inferMimeType(file);
    setSelectedFile({ name: file.name, size: file.size, mimeType });
    setParsing(true);
    setParseError('');
    setAppliedBanner('');

    try {
      const isPlainText =
        mimeType.startsWith('text/') ||
        lower.endsWith('.txt') ||
        lower.endsWith('.md') ||
        lower.endsWith('.csv');

      let payload: { rawText?: string; fileBase64?: string; mimeType?: string };
      if (isPlainText) {
        payload = { rawText: await file.text() };
      } else {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        payload = { fileBase64: btoa(binary), mimeType };
      }

      const parsed = await callAiEndpoint<ParsedResumeResult>('/api/ai/parse-resume', payload);
      applyAndSelectResult(parsed);
    } catch (err: any) {
      setParseError(err?.message || 'Scan failed. Try pasting text.');
    } finally {
      setParsing(false);
    }
  };

  const runTextParse = async (textOverride?: string) => {
    const clean = (textOverride ?? rawText).trim();
    if (clean.length < 25 || clean === lastScannedTextRef.current) return;
    lastScannedTextRef.current = clean;
    setParsing(true);
    setParseError('');
    setAppliedBanner('');
    try {
      const parsed = await callAiEndpoint<ParsedResumeResult>('/api/ai/parse-resume', {
        rawText: clean,
      });
      applyAndSelectResult(parsed);
    } catch (err: any) {
      setParseError(err?.message || 'Scan failed.');
    } finally {
      setParsing(false);
    }
  };

  const handleTextChange = (val: string) => {
    setRawText(val);
    if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    if (val.trim().length >= 40) {
      debounceTimerRef.current = window.setTimeout(() => {
        runTextParse(val);
      }, 950);
    }
  };

  const handleApplyToProfile = () => {
    if (!parsedResult) return;

    const filtered: ParsedResumeResult = {
      ...parsedResult,
      fullName: includeIdentity ? parsedResult.fullName : { value: '', confidence: 0 },
      email: includeIdentity ? parsedResult.email : { value: '', confidence: 0 },
      mobile: includeIdentity ? parsedResult.mobile : { value: '', confidence: 0 },
      city: includeIdentity ? parsedResult.city : { value: '', confidence: 0 },
      headline: includeSummary ? parsedResult.headline : { value: '', confidence: 0 },
      summary: includeSummary ? parsedResult.summary : { value: '', confidence: 0 },
      totalExperience: includeSummary
        ? parsedResult.totalExperience
        : { value: 0, confidence: 0 },
      noticePeriodDays: includeNoticePeriod
        ? parsedResult.noticePeriodDays
        : { value: 0, confidence: 0 },
      servingNotice: includeNoticePeriod
        ? parsedResult.servingNotice
        : { value: false, confidence: 0 },
      lastWorkingDay: includeNoticePeriod
        ? parsedResult.lastWorkingDay
        : { value: '', confidence: 0 },
      noticeSummary: includeNoticePeriod
        ? parsedResult.noticeSummary
        : { value: '', confidence: 0 },
      skills: {
        value: selectedSkills,
        confidence: parsedResult.skills.confidence,
      },
      experience: {
        value: parsedResult.experience.value.filter((_, i) => selectedExpIndices.includes(i)),
        confidence: parsedResult.experience.confidence,
      },
      education: {
        value: parsedResult.education.value.filter((_, i) => selectedEduIndices.includes(i)),
        confidence: parsedResult.education.confidence,
      },
      projects: {
        value: parsedResult.projects.value.filter((_, i) => selectedProjIndices.includes(i)),
        confidence: parsedResult.projects.confidence,
      },
    };

    onApplyParsed(filtered, {
      mode: applyMode,
      includeIdentity,
      includeSummary,
      includeNoticePeriod,
    });

    setAppliedBanner(
      `Updated: ${filtered.skills.value.length} skills · ${filtered.experience.value.length} roles`
    );
    pushToast({ title: 'Profile updated', variant: 'success' });
  };

  const toggleSkill = (skill: string) => {
    setSelectedSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const toggleIndex = (
    idx: number,
    setter: React.Dispatch<React.SetStateAction<number[]>>
  ) => {
    setter((prev) => (prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]));
  };

  return (
    <div className="relative overflow-hidden rounded-[12px] fancy-card-glow p-5 space-y-4">
      {parsing && <div className="ai-scan-beam" aria-hidden="true" />}

      {/* Compact Header & Input Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hg-border)] pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[6px] fancy-gradient-btn flex items-center justify-center shrink-0">
            <ScanLine className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-serif-display text-lg font-semibold fancy-text-gradient leading-tight">
              AI Resume Scanner &amp; Sync
            </h3>
            <p className="text-[11px] text-[var(--hg-muted-fg)]">
              Extracts employment history, skills, and notice period automatically
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <MicTranscribeButton
            disabled={parsing}
            label="Auto Mic"
            contextHint="Transcribe candidate resume summary, skills, and work history."
            onTranscript={(spoken) => {
              const combined = [rawText.trim(), spoken].filter(Boolean).join('\n');
              setInputMode('text');
              setRawText(combined);
              runTextParse(combined);
            }}
          />

          <div className="flex items-center gap-1 p-1 rounded-[4px] bg-[var(--hg-muted)]">
            <button
              type="button"
              onClick={() => {
                setInputMode('document');
                setParseError('');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-[3px] cursor-pointer whitespace-nowrap shrink-0 ${
                inputMode === 'document'
                  ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                  : 'text-[var(--hg-muted-fg)]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              File
            </button>
            <button
              type="button"
              onClick={() => {
                setInputMode('text');
                setParseError('');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-[3px] cursor-pointer whitespace-nowrap shrink-0 ${
                inputMode === 'text'
                  ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                  : 'text-[var(--hg-muted-fg)]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Text
            </button>
          </div>
        </div>
      </div>

      {/* Mode 1: Auto Document Scanner */}
      {inputMode === 'document' ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) runFileParse(f);
          }}
          className={`rounded-[8px] border border-dashed p-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isDragging
              ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)]/35'
              : 'border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-accent)]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[6px] bg-[var(--hg-primary-soft)] text-[var(--hg-primary)] flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--hg-fg)] truncate">
                {parsing
                  ? `Scanning ${selectedFile?.name || 'resume'}...`
                  : selectedFile
                  ? selectedFile.name
                  : 'Drop resume (PDF, DOCX, TXT, Image)'}
              </p>
              <p className="text-[11px] text-[var(--hg-muted-fg)] font-mono-tabular">
                {selectedFile ? formatBytes(selectedFile.size) : 'Auto-scans on upload'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              {parsing ? 'Scanning...' : selectedFile ? 'Rescan File' : 'Upload & Scan'}
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md,.rtf,.png,.jpg,.jpeg,.webp"
                className="sr-only"
                disabled={parsing}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) runFileParse(f);
                  e.target.value = '';
                }}
              />
            </label>
            {onSwitchManual && (
              <button
                type="button"
                onClick={onSwitchManual}
                className="px-3 py-2 rounded-[4px] border border-[var(--hg-border)] text-xs font-semibold text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer whitespace-nowrap shrink-0"
              >
                Manual
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Mode 2: Auto-Scanning Raw Text */
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label htmlFor="resume-raw-text" className="text-xs font-semibold text-[var(--hg-fg)]">
              Paste or Dictate Resume
            </label>
            <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
              {parsing ? 'Auto-scanning...' : `${rawText.trim().length.toLocaleString()} chars`}
            </span>
          </div>
          <textarea
            id="resume-raw-text"
            rows={4}
            value={rawText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Paste resume text — scans automatically..."
            className="w-full px-3 py-2 text-xs leading-relaxed rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] focus:outline-none focus:border-[var(--hg-accent)]"
          />
          <div className="flex items-center justify-end gap-2">
            {rawText && (
              <button
                type="button"
                onClick={() => {
                  setRawText('');
                  lastScannedTextRef.current = '';
                }}
                disabled={parsing}
                className="px-3 py-1.5 rounded-[4px] border border-[var(--hg-border)] text-xs font-semibold text-[var(--hg-muted-fg)] cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              disabled={parsing || rawText.trim().length < 25}
              onClick={() => runTextParse(rawText)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <ScanLine className="w-3.5 h-3.5" />
              {parsing ? 'Scanning...' : 'Scan Now'}
            </button>
          </div>
        </div>
      )}

      {parseError && (
        <div className="p-3 rounded-[6px] border border-[var(--hg-warning)] bg-[var(--hg-warning-soft)] text-xs text-[var(--hg-warning)] flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {parseError}
          </span>
          <button type="button" onClick={() => setParseError('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {appliedBanner && (
        <div className="p-3 rounded-[6px] border border-[var(--hg-success)] bg-[var(--hg-success-soft)] text-xs text-[var(--hg-success)] flex items-center justify-between gap-3 font-semibold">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {appliedBanner}
          </span>
          <button type="button" onClick={() => setAppliedBanner('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Compact Extracted Review & Refine */}
      {parsedResult && (
        <div className="rounded-[8px] border border-[var(--hg-accent)]/40 bg-[var(--hg-bg)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hg-border)] pb-2.5">
            <span className="text-xs font-semibold text-[var(--hg-fg)] font-mono-tabular">
              {selectedSkills.length} skills · {selectedExpIndices.length} roles ·{' '}
              {selectedEduIndices.length} edu · {selectedProjIndices.length} projects
            </span>
            <button
              type="button"
              onClick={() => setParsedResult(null)}
              className="text-[11px] font-semibold text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
            >
              Hide
            </button>
          </div>

          {parsedResult.skills.value.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold flex items-center gap-1.5 text-[var(--hg-muted-fg)]">
                <Layers className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
                Skills
              </p>
              <div className="flex flex-wrap gap-1.5">
                {parsedResult.skills.value.map((skill) => {
                  const active = selectedSkills.includes(skill);
                  return (
                    <button
                      key={skill}
                      type="button"
                      onClick={() => toggleSkill(skill)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border text-xs cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[var(--hg-primary)] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] font-semibold'
                          : 'border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-muted-fg)]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3 shrink-0" />}
                      <span>{skill}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {hasNoticeInfo(parsedResult) && (
            <label className="flex items-start justify-between gap-3 p-2.5 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs cursor-pointer">
              <div className="flex items-start gap-2 min-w-0">
                <input
                  type="checkbox"
                  checked={includeNoticePeriod}
                  onChange={(e) => setIncludeNoticePeriod(e.target.checked)}
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--hg-fg)] flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
                    <span>Notice Period &amp; Availability Detected</span>
                  </p>
                  <p className="text-[11px] text-[var(--hg-muted-fg)] font-mono-tabular mt-0.5">
                    {parsedResult.noticePeriodDays.value === 0
                      ? 'Immediate Joiner (0 days)'
                      : `${parsedResult.noticePeriodDays.value} days notice`}
                    {parsedResult.servingNotice.value ? ' · Serving notice' : ''}
                    {parsedResult.lastWorkingDay.value
                      ? ` · LWD ${parsedResult.lastWorkingDay.value}`
                      : ''}
                    {parsedResult.noticeSummary.value
                      ? ` · "${parsedResult.noticeSummary.value}"`
                      : ''}
                  </p>
                </div>
              </div>
            </label>
          )}

          {parsedResult.experience.value.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold flex items-center gap-1.5 text-[var(--hg-muted-fg)]">
                <Briefcase className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
                Employment History
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {parsedResult.experience.value.map((exp, idx) => (
                  <label
                    key={`${exp.company}-${idx}`}
                    className="flex items-start gap-2 p-2.5 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedExpIndices.includes(idx)}
                      onChange={() => toggleIndex(idx, setSelectedExpIndices)}
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--hg-fg)]">
                        {exp.role} · {exp.company}
                      </p>
                      {exp.period && (
                        <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
                          {exp.period}
                        </p>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {parsedResult.education.value.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold flex items-center gap-1.5 text-[var(--hg-muted-fg)]">
                <GraduationCap className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
                Education
              </p>
              <div className="flex flex-wrap gap-2">
                {parsedResult.education.value.map((edu, idx) => (
                  <label
                    key={`${edu.degree}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[11px] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedEduIndices.includes(idx)}
                      onChange={() => toggleIndex(idx, setSelectedEduIndices)}
                    />
                    <span>{edu.degree}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--hg-border)]">
            <div className="flex items-center gap-3 text-[11px]">
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="radio"
                  name="resume-apply-mode"
                  checked={applyMode === 'merge'}
                  onChange={() => setApplyMode('merge')}
                />
                <span>Merge</span>
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="radio"
                  name="resume-apply-mode"
                  checked={applyMode === 'replace'}
                  onChange={() => setApplyMode('replace')}
                />
                <span>Replace</span>
              </label>
            </div>

            <button
              type="button"
              onClick={handleApplyToProfile}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[4px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              Re-Apply Selection
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
