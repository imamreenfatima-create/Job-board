import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { callAiEndpoint, callRpc } from '../lib/api';
import { wizardStepVariants } from '../lib/motion';
import { SectionHeader, SuccessCheckmark } from '../components/ui/EditorialPrimitives';
import type {
  CompleteJdlResult,
  Job,
  ParsedJdResult,
  QuestionType,
  ScreeningQuestion,
} from '../types';

const DESIGNATION_CHIPS = [
  'Software Engineer II',
  'Senior Software Engineer',
  'Staff Engineer',
  'Data Engineer',
  'Engineering Manager',
  'Applied AI Engineer',
];

const CITY_AUTOCOMPLETE = [
  'Indiranagar, Bengaluru',
  'Koramangala, Bengaluru',
  'Whitefield, Bengaluru',
  'HSR Layout, Bengaluru',
  'BKC, Mumbai',
  'HITEC City, Hyderabad',
  'Pune',
  'Remote (India)',
];

const SKILL_SUGGESTIONS = [
  'TypeScript',
  'React',
  'Node.js',
  'PostgreSQL',
  'Python',
  'Apache Spark',
  'SQL',
  'Docker',
];

const FIELD_META: Record<string, { label: string; hint: string }> = {
  title: { label: 'Job Title', hint: 'Role headline shown to candidates (e.g. Senior Data Engineer)' },
  designation: { label: 'Designation', hint: 'Level or functional title (e.g. Engineering Manager)' },
  companyName: { label: 'Company Name', hint: 'Hiring organisation name' },
  function: { label: 'Department / Function', hint: 'Team function (e.g. Engineering, Data, Product)' },
  locations: { label: 'Locations', hint: 'City, hub, or Remote location' },
  skills: { label: 'Required Skills', hint: 'Core skills candidates must have' },
  experience: { label: 'Experience Range', hint: 'Minimum and maximum years of experience' },
  salary: { label: 'Budget / Salary Range (LPA)', hint: 'Compensation range in LPA' },
  workMode: { label: 'Work Mode', hint: 'On-site, Hybrid, or Remote' },
  employmentType: { label: 'Employment Type', hint: 'Full-time, Contract, Part-time, or Internship' },
  education: { label: 'Education Qualification', hint: 'Required or preferred degree' },
  description: { label: 'Job Description', hint: 'Summary of responsibilities and qualifications' },
};

async function fileToAiPayload(file: File): Promise<{ rawText?: string; fileBase64?: string; mimeType?: string }> {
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
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function PostJobWizardPage({
  draftJob,
  onDone,
}: {
  draftJob?: Job | null;
  onDone: () => void;
}) {
  const { user, company, creditBalance, setCreditBalance } = useAuth();
  const { pushToast } = useToast();

  const [liveJobCount, setLiveJobCount] = useState<number>(0);
  const [maxLiveJobs, setMaxLiveJobs] = useState<number>(5);

  useEffect(() => {
    let active = true;
    callRpc<{ jobs: Job[]; liveJobCount?: number; maxLiveJobs?: number }>('jobs.list', {
      mineOnly: true,
    })
      .then((res) => {
        if (!active) return;
        if (typeof res.liveJobCount === 'number') setLiveJobCount(res.liveJobCount);
        else setLiveJobCount((res.jobs || []).filter((j) => j.status === 'live').length);
        if (typeof res.maxLiveJobs === 'number' && res.maxLiveJobs > 0) {
          setMaxLiveJobs(res.maxLiveJobs);
        }
      })
      .catch(() => {
        // Non-blocking; server still enforces the limit on publish.
      });
    return () => {
      active = false;
    };
  }, []);

  const isAtLiveLimit =
    user?.role !== 'admin' && liveJobCount >= maxLiveJobs && draftJob?.status !== 'live';

  const [step, setStep] = useState(draftJob?.draftStep || 1);
  const [direction, setDirection] = useState(1);
  const [jobId, setJobId] = useState<string | undefined>(draftJob?.id || undefined);

  // Step 1 fields
  const [title, setTitle] = useState(draftJob?.title || '');
  const [designation, setDesignation] = useState(draftJob?.designation || '');
  const [hideDesignation, setHideDesignation] = useState(draftJob?.hideDesignation || false);
  const [companyName, setCompanyName] = useState(
    draftJob?.companyName || company?.name || 'Kestrel Labs'
  );
  const [hideCompany, setHideCompany] = useState(draftJob?.hideCompany || false);
  const [fnName, setFnName] = useState(draftJob?.function || 'Engineering');
  const [industry, setIndustry] = useState(draftJob?.industry || company?.industry || 'Enterprise AI');
  const [employmentType, setEmploymentType] = useState<Job['employmentType']>(
    draftJob?.employmentType || 'Full-time'
  );
  const [workMode, setWorkMode] = useState<Job['workMode']>(draftJob?.workMode || 'Hybrid');
  const [locations, setLocations] = useState<string[]>(
    draftJob?.locations?.length ? draftJob.locations : ['Indiranagar, Bengaluru']
  );
  const [locInput, setLocInput] = useState('');
  const [openings, setOpenings] = useState(draftJob?.openings || 1);
  const [minExp, setMinExp] = useState(draftJob?.minExp ?? 3);
  const [maxExp, setMaxExp] = useState(draftJob?.maxExp ?? 7);
  const [minSalary, setMinSalary] = useState(draftJob?.minSalary ?? 24);
  const [maxSalary, setMaxSalary] = useState(draftJob?.maxSalary ?? 38);
  const [hideBudget, setHideBudget] = useState(draftJob?.hideBudget || false);
  const [education, setEducation] = useState(
    draftJob?.education || 'B.Tech / B.E. or equivalent experience'
  );
  const [skills, setSkills] = useState<string[]>(draftJob?.skills || ['TypeScript', 'React']);
  const [skillInput, setSkillInput] = useState('');
  const [description, setDescription] = useState(draftJob?.description || '');
  const [postingType, setPostingType] = useState<'standard' | 'premium'>(
    draftJob?.postingType === 'premium' ? 'premium' : 'standard'
  );

  // JD Upload & Mic Dictation state
  const [jdParsing, setJdParsing] = useState(false);
  const [jdFileName, setJdFileName] = useState('');
  const [micOpen, setMicOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [dictationText, setDictationText] = useState('');
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [missingMessage, setMissingMessage] = useState('');
  const [missingPopupOpen, setMissingPopupOpen] = useState(false);
  const [highlightedFields, setHighlightedFields] = useState<string[]>([]);
  const [followupAnswer, setFollowupAnswer] = useState('');

  const jdFileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecognitionRef = useRef<any>(null);
  const speechTranscriptRef = useRef<string>('');
  const accumulatedSpeechRef = useRef<string>('');
  const manualRecordingRef = useRef<boolean>(false);
  const mergeModeRef = useRef<boolean>(false);

  // Step 2 Screening Questions
  const [questions, setQuestions] = useState<ScreeningQuestion[]>(
    draftJob?.screeningQuestions || []
  );
  const [qPrompt, setQPrompt] = useState('');
  const [qType, setQType] = useState<QuestionType>('yes_no');
  const [qOptions, setQOptions] = useState('');
  const [qPreferred, setQPreferred] = useState('Yes');
  const [qMustHave, setQMustHave] = useState(false);

  // Step 3 Consent & Publish
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [suggestingQuestions, setSuggestingQuestions] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState('');
  const [publishedJob, setPublishedJob] = useState<Job | null>(null);
  const [publishing, setPublishing] = useState(false);

  const step1Valid =
    title.trim().length > 2 &&
    designation.trim().length > 1 &&
    companyName.trim().length > 1 &&
    fnName.trim().length > 1 &&
    locations.length > 0 &&
    skills.length > 0 &&
    description.trim().length > 20;

  const clearHighlight = (key: string) => {
    setHighlightedFields((prev) => prev.filter((k) => k !== key));
  };

  const applyParsedJd = (parsed: ParsedJdResult, mergeMode = false) => {
    const nextTitle = parsed.title?.trim() || (mergeMode ? title : '');
    const nextDesignation = parsed.designation?.trim() || (mergeMode ? designation : '');
    const nextCompany = parsed.companyName?.trim() || companyName;
    const nextFunction = parsed.function?.trim() || fnName;
    const nextIndustry = parsed.industry?.trim() || industry;
    const nextLocations =
      parsed.locations?.length > 0
        ? mergeMode
          ? Array.from(new Set([...locations, ...parsed.locations]))
          : parsed.locations
        : mergeMode
        ? locations
        : [];
    const nextSkills =
      parsed.skills?.length > 0
        ? mergeMode
          ? Array.from(new Set([...skills, ...parsed.skills]))
          : parsed.skills
        : mergeMode
        ? skills
        : [];
    const nextDescription = parsed.description?.trim() || (mergeMode ? description : '');

    setTitle(nextTitle);
    setDesignation(nextDesignation);
    setCompanyName(nextCompany);
    setFnName(nextFunction);
    setIndustry(nextIndustry);
    if (parsed.employmentType) setEmploymentType(parsed.employmentType);
    if (parsed.workMode) setWorkMode(parsed.workMode);
    if (nextLocations.length > 0 || !mergeMode) setLocations(nextLocations);
    if (parsed.openings > 0) setOpenings(parsed.openings);
    if (parsed.minExp > 0 || parsed.maxExp > 0) {
      setMinExp(parsed.minExp);
      setMaxExp(Math.max(parsed.minExp, parsed.maxExp));
    }
    if (parsed.minSalary > 0 || parsed.maxSalary > 0) {
      setMinSalary(parsed.minSalary);
      setMaxSalary(Math.max(parsed.minSalary, parsed.maxSalary));
    }
    if (parsed.education?.trim()) setEducation(parsed.education.trim());
    if (nextSkills.length > 0 || !mergeMode) setSkills(nextSkills);
    setDescription(nextDescription);

    // Combine AI-reported missing fields with empty mandatory UI fields
    const missingSet = new Set<string>(
      (parsed.missingFields || [])
        .map((f) => f.trim())
        .filter((f) => Boolean(FIELD_META[f]))
    );
    if (!nextTitle.trim()) missingSet.add('title');
    if (!nextDesignation.trim()) missingSet.add('designation');
    if (!nextCompany.trim()) missingSet.add('companyName');
    if (!nextFunction.trim()) missingSet.add('function');
    if (nextLocations.length === 0) missingSet.add('locations');
    if (nextSkills.length === 0) missingSet.add('skills');
    if (!nextDescription.trim() || nextDescription.trim().length <= 20) missingSet.add('description');

    // If user filled them in mergeMode, remove from missing
    if (mergeMode) {
      if (nextTitle.trim()) missingSet.delete('title');
      if (nextDesignation.trim()) missingSet.delete('designation');
      if (nextCompany.trim()) missingSet.delete('companyName');
      if (nextFunction.trim()) missingSet.delete('function');
      if (nextLocations.length > 0) missingSet.delete('locations');
      if (nextSkills.length > 0) missingSet.delete('skills');
      if (nextDescription.trim().length > 20) missingSet.delete('description');
      if (parsed.minExp > 0 || parsed.maxExp > 0) missingSet.delete('experience');
      if (parsed.minSalary > 0 || parsed.maxSalary > 0) missingSet.delete('salary');
      if (parsed.education?.trim()) missingSet.delete('education');
      if (parsed.workMode) missingSet.delete('workMode');
      if (parsed.employmentType) missingSet.delete('employmentType');
    }

    const missed = Array.from(missingSet);
    setMissingFields(missed);
    setHighlightedFields(missed);
    if (missed.length > 0) {
      setMissingPopupOpen(true);
    } else {
      setMissingPopupOpen(false);
      pushToast({
        title: 'All job fields auto-filled cleanly',
        variant: 'success',
      });
    }
  };

  const applyCompleteJdl = (jdl: CompleteJdlResult, mergeMode = false) => {
    const isUnclear = Boolean(jdl.isUnclearOrRandom);

    if (!isUnclear || mergeMode) {
      if (jdl.title?.trim()) setTitle(jdl.title.trim());
      if (jdl.designation?.trim()) setDesignation(jdl.designation.trim());
      if (jdl.companyName?.trim()) setCompanyName(jdl.companyName.trim());
      if (jdl.function?.trim()) setFnName(jdl.function.trim());
      if (jdl.industry?.trim()) setIndustry(jdl.industry.trim());
      if (jdl.employmentType) setEmploymentType(jdl.employmentType);
      if (jdl.workMode) setWorkMode(jdl.workMode);
      if (jdl.locations?.length) {
        setLocations(
          mergeMode ? Array.from(new Set([...locations, ...jdl.locations])) : jdl.locations
        );
      }
      if (jdl.openings > 0) setOpenings(jdl.openings);
      if (jdl.minExp > 0 || jdl.maxExp > 0) {
        setMinExp(jdl.minExp);
        setMaxExp(Math.max(jdl.minExp, jdl.maxExp));
      }
      if (jdl.minSalary > 0 || jdl.maxSalary > 0) {
        setMinSalary(jdl.minSalary);
        setMaxSalary(Math.max(jdl.minSalary, jdl.maxSalary));
      }
      if (jdl.education?.trim()) setEducation(jdl.education.trim());
      if (jdl.skills?.length) {
        setSkills(mergeMode ? Array.from(new Set([...skills, ...jdl.skills])) : jdl.skills);
      }
      if (jdl.description?.trim()) setDescription(jdl.description.trim());
    }

    // Automatically apply requested confidentiality settings
    if (mergeMode) {
      if (jdl.hideCompany) setHideCompany(true);
      if (jdl.hideBudget) setHideBudget(true);
      if (jdl.hideDesignation) setHideDesignation(true);
    } else {
      setHideCompany(Boolean(jdl.hideCompany));
      setHideBudget(Boolean(jdl.hideBudget));
      setHideDesignation(Boolean(jdl.hideDesignation));
    }

    if (jdl.screeningQuestions?.length) {
      const mapped: ScreeningQuestion[] = jdl.screeningQuestions.slice(0, 10).map((q, idx) => ({
        id: `sq_ai_${Date.now()}_${idx}`,
        prompt: q.prompt,
        type: q.type,
        options: q.options,
        preferredAnswer: q.preferredAnswer,
        mustHave: Boolean(q.mustHave),
      }));
      if (mergeMode) {
        setQuestions((prev) => {
          const seen = new Set(prev.map((p) => p.prompt.toLowerCase().trim()));
          const additions = mapped.filter((m) => !seen.has(m.prompt.toLowerCase().trim()));
          return [...prev, ...additions].slice(0, 10);
        });
      } else {
        setQuestions(mapped);
      }
    }

    const missedSet = new Set<string>(
      (jdl.missingFields || [])
        .map((f) => f.trim())
        .filter((f) => Boolean(FIELD_META[f]))
    );
    if (jdl.hideBudget) missedSet.delete('salary');
    if (jdl.hideCompany) missedSet.delete('companyName');
    if (jdl.hideDesignation) missedSet.delete('designation');

    if (isUnclear && !mergeMode) {
      if (!jdl.title?.trim()) missedSet.add('title');
      if (!jdl.locations?.length) missedSet.add('locations');
      if (!jdl.skills?.length) missedSet.add('skills');
    }

    const missed = Array.from(missedSet);
    if (missed.length > 0 || isUnclear) {
      const readableList = missed
        .map((k) => FIELD_META[k]?.label || k)
        .join(', ');
      const msg =
        jdl.missingMessage?.trim() ||
        `You have missed this information${readableList ? `: ${readableList}` : ''}. Please tell me about this.`;
      setMissingFields(missed.length > 0 ? missed : ['title', 'locations', 'skills', 'experience', 'salary']);
      setHighlightedFields(missed);
      setMissingMessage(msg);
      setMissingPopupOpen(true);
      pushToast({
        title: 'Missing information detected — please complete the highlighted fields.',
        variant: 'error',
      });
      return;
    }

    setMissingFields([]);
    setHighlightedFields([]);
    setMissingMessage('');
    setMissingPopupOpen(false);
    pushToast({
      title: `Professional JD & ${jdl.screeningQuestions?.length || 0} screening questions ready`,
      variant: 'success',
    });
  };

  const handleJdUpload = async (file: File) => {
    setJdFileName(file.name);
    setJdParsing(true);
    try {
      const payload = await fileToAiPayload(file);
      const res = await callAiEndpoint<{ jdl: CompleteJdlResult }>('/api/ai/auto-jdl', payload);
      applyCompleteJdl(res.jdl, false);
    } catch (err: any) {
      pushToast({ title: err.message || 'Could not parse uploaded JD.', variant: 'error' });
    } finally {
      setJdParsing(false);
    }
  };

  const parseDictationOrAudio = async (opts: {
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
    mergeMode?: boolean;
  }) => {
    setJdParsing(true);
    try {
      const res = await callAiEndpoint<{ jdl: CompleteJdlResult; transcript?: string }>(
        '/api/ai/auto-jdl',
        {
          rawText: opts.text,
          audioBase64: opts.audioBase64,
          audioMimeType: opts.audioMimeType,
        }
      );
      if (res.transcript) {
        setDictationText((prev) =>
          [prev.trim(), res.transcript!.trim()].filter(Boolean).join('\n')
        );
      }
      applyCompleteJdl(res.jdl, Boolean(opts.mergeMode));
    } catch (err: any) {
      pushToast({
        title: err.message || 'Could not generate role details.',
        variant: 'error',
      });
    } finally {
      setJdParsing(false);
    }
  };

  const stopMicDictation = async (overrideMergeMode?: boolean) => {
    manualRecordingRef.current = false;
    setIsRecording(false);
    const useMerge =
      typeof overrideMergeMode === 'boolean' ? overrideMergeMode : mergeModeRef.current;

    try {
      speechRecognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    speechRecognitionRef.current = null;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
      return;
    }

    const combinedSpeech = [accumulatedSpeechRef.current.trim(), speechTranscriptRef.current.trim()]
      .filter(Boolean)
      .join(' ')
      .trim();
    const finalText = combinedSpeech || dictationText.trim();
    if (finalText) {
      setDictationText(finalText);
      await parseDictationOrAudio({ text: finalText, mergeMode: useMerge });
    } else {
      pushToast({
        title: 'No speech captured — please speak your role details and click Stop.',
        variant: 'warning',
      });
    }
  };

  const startMicDictation = async (mergeMode = false) => {
    if (manualRecordingRef.current) return;
    setMicOpen(true);
    manualRecordingRef.current = true;
    mergeModeRef.current = mergeMode;
    speechTranscriptRef.current = '';
    accumulatedSpeechRef.current = mergeMode ? dictationText.trim() : '';

    // 1) Web Speech API for live transcript preview (restarts seamlessly if browser pauses while manualRecordingRef is true)
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const startSpeechRecognition = () => {
      if (!SpeechRec || !manualRecordingRef.current) return;
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = 'en-IN';
        rec.onresult = (event: any) => {
          let segment = '';
          for (let i = 0; i < event.results.length; i++) {
            segment += event.results[i][0].transcript + ' ';
          }
          speechTranscriptRef.current = segment.trim();
          const preview = [accumulatedSpeechRef.current, speechTranscriptRef.current]
            .filter(Boolean)
            .join('\n');
          setDictationText(preview);
        };
        rec.onerror = () => {
          // Audio MediaRecorder fallback keeps recording until manual stop
        };
        rec.onend = () => {
          if (speechTranscriptRef.current.trim()) {
            accumulatedSpeechRef.current = [
              accumulatedSpeechRef.current.trim(),
              speechTranscriptRef.current.trim(),
            ]
              .filter(Boolean)
              .join(' ');
            speechTranscriptRef.current = '';
          }
          if (manualRecordingRef.current) {
            startSpeechRecognition();
          }
        };
        rec.start();
        speechRecognitionRef.current = rec;
      } catch {
        speechRecognitionRef.current = null;
      }
    };
    startSpeechRecognition();

    // 2) MediaRecorder audio capture — manual stop ONLY (no auto-stop silence timer)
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
          const combinedSpeech = [
            accumulatedSpeechRef.current.trim(),
            speechTranscriptRef.current.trim(),
          ]
            .filter(Boolean)
            .join('\n')
            .trim();

          if (combinedSpeech) {
            setDictationText(combinedSpeech);
            await parseDictationOrAudio({
              text: combinedSpeech,
              mergeMode: mergeModeRef.current,
            });
          } else if (audioChunksRef.current.length > 0) {
            const blob = new Blob(audioChunksRef.current, {
              type: recorder.mimeType || 'audio/webm',
            });
            if (blob.size < 150) {
              pushToast({
                title: 'No audio captured — please check your mic and try again.',
                variant: 'warning',
              });
              return;
            }
            const audioBase64 = await blobToBase64(blob);
            await parseDictationOrAudio({
              text: mergeModeRef.current ? dictationText.trim() : undefined,
              audioBase64,
              audioMimeType: recorder.mimeType || 'audio/webm',
              mergeMode: mergeModeRef.current,
            });
          }
        };
        recorder.start(500);
        mediaRecorderRef.current = recorder;
        setIsRecording(true);
        return;
      } catch (err: any) {
        const name = String(err?.name || '');
        if (!speechRecognitionRef.current) {
          manualRecordingRef.current = false;
          pushToast({
            title:
              name === 'NotAllowedError'
                ? 'Microphone permission blocked — allow mic access in your browser.'
                : 'Mic unavailable — type or drop a JD.',
            variant: 'warning',
          });
          return;
        }
      }
    }

    if (speechRecognitionRef.current) {
      setIsRecording(true);
    } else {
      manualRecordingRef.current = false;
      pushToast({
        title: 'Mic unavailable — type or drop a JD.',
        variant: 'warning',
      });
    }
  };

  useEffect(() => {
    return () => {
      manualRecordingRef.current = false;
      try {
        speechRecognitionRef.current?.stop();
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const buildPayload = (targetStep = step) => ({
    id: jobId,
    title,
    designation,
    hideDesignation,
    companyName,
    hideCompany,
    function: fnName,
    industry,
    employmentType,
    workMode,
    locations,
    openings,
    minExp,
    maxExp,
    minSalary,
    maxSalary,
    hideBudget,
    education,
    skills,
    description,
    postingType,
    screeningQuestions: questions,
    draftStep: targetStep,
  });

  const saveDraft = async (silent = false, targetStep = step) => {
    if (!title.trim()) return;
    setSavingDraft(true);
    try {
      const res = await callRpc<{ job: Job }>('jobs.saveDraft', buildPayload(targetStep));
      setJobId(res.job.id);
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      if (!silent) pushToast({ title: 'Draft saved', variant: 'success' });
    } catch (err: any) {
      if (!silent) pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSavingDraft(false);
    }
  };

  // Auto-save draft every 20 seconds
  useEffect(() => {
    if (publishedJob) return;
    const timer = window.setInterval(() => {
      if (title.trim()) saveDraft(true);
    }, 20000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, designation, description, skills, locations, questions, step, publishedJob]);

  const handleGenerateDescription = async () => {
    if (!title.trim()) {
      pushToast({ title: 'Enter a Job Title first', variant: 'warning' });
      return;
    }
    setGeneratingAi(true);
    try {
      const res = await callAiEndpoint<{ description: string }>(
        '/api/ai/generate-job-description',
        {
          title,
          designation,
          companyName,
          hideCompany,
          functionName: fnName,
          industry,
          employmentType,
          workMode,
          locations,
          minExp,
          maxExp,
          skills,
        }
      );
      setDescription(res.description);
      clearHighlight('description');
      pushToast({ title: 'Job description drafted with AI', variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSuggestQuestions = async () => {
    setSuggestingQuestions(true);
    try {
      const res = await callAiEndpoint<{ questions: ScreeningQuestion[] }>(
        '/api/ai/suggest-questions',
        { title, description, skills, minExp }
      );
      setQuestions((prev) => [...prev, ...res.questions].slice(0, 10));
      pushToast({ title: `Added ${res.questions.length} suggested questions`, variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSuggestingQuestions(false);
    }
  };

  const addQuestion = () => {
    if (!qPrompt.trim() || questions.length >= 10) return;
    const newQ: ScreeningQuestion = {
      id: `sq_${Date.now()}`,
      prompt: qPrompt.trim(),
      type: qType,
      options:
        qType === 'single_choice' || qType === 'multiple_choice'
          ? qOptions
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
      preferredAnswer: qPreferred.trim() || undefined,
      mustHave: qMustHave,
    };
    setQuestions((prev) => [...prev, newQ]);
    setQPrompt('');
    setQOptions('');
    setQPreferred('');
    setQMustHave(false);
  };

  const moveQuestion = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const copy = [...questions];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setQuestions(copy);
  };

  const handlePublish = async () => {
    if (!consentAccepted || !step1Valid) return;
    setPublishing(true);
    try {
      const res = await callRpc<{ job: Job; creditBalance: number }>('jobs.publish', {
        ...buildPayload(3),
        consentAccepted: true,
      });
      setCreditBalance(res.creditBalance);
      setPublishedJob(res.job);
      pushToast({ title: 'Job published live!', variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setPublishing(false);
    }
  };

  const fieldRing = (key: string) =>
    highlightedFields.includes(key)
      ? 'border-[var(--hg-danger)] ring-1 ring-[var(--hg-danger)]/40 bg-[var(--hg-danger-soft)]/30'
      : 'border-[var(--hg-border)] bg-[var(--hg-bg)]';

  if (publishedJob) {
    const shareUrl = `${window.location.origin}/?job=${publishedJob.id}`;
    return (
      <div className="max-w-xl mx-auto px-6 py-16 text-center space-y-5">
        <SuccessCheckmark size={64} />
        <h2 className="font-serif-display text-3xl font-semibold">Job Published Live</h2>
        <p className="text-sm text-[var(--hg-muted-fg)]">
          "{publishedJob.title}" is now visible to candidates with verified authorization consent recorded ({publishedJob.consentVersion}).
        </p>
        <div className="p-3 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] flex items-center justify-between gap-2 text-xs font-mono-tabular">
          <span className="truncate">{shareUrl}</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(shareUrl);
              pushToast({ title: 'Shareable link copied', variant: 'success' });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] cursor-pointer shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onDone}
            className="px-5 py-2.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
          >
            View in My Jobs
          </button>
          <button
            type="button"
            onClick={() => {
              setPublishedJob(null);
              setJobId(undefined);
              setTitle('');
              setDescription('');
              setQuestions([]);
              setConsentAccepted(false);
              setMissingFields([]);
              setHighlightedFields([]);
              setStep(1);
            }}
            className="px-5 py-2.5 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
          >
            Post Another Job
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="03"
        title="Role Builder"
        subtitle={`Step ${step}/3 · Auto-Role & live preview`}
        action={
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {user?.role !== 'admin' && (
              <span
                className={`font-mono-tabular font-semibold px-2.5 py-1 rounded-[3px] border ${
                  isAtLiveLimit
                    ? 'border-[var(--hg-danger)]/50 bg-[var(--hg-danger-soft)]/50 text-[var(--hg-danger)]'
                    : 'border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-muted-fg)]'
                }`}
              >
                {liveJobCount} / {maxLiveJobs} live jobs
              </span>
            )}
            {lastSavedAt && (
              <span className="font-mono-tabular text-[var(--hg-muted-fg)]">
                Draft saved {lastSavedAt}
              </span>
            )}
            <button
              type="button"
              disabled={savingDraft || !title.trim()}
              onClick={() => saveDraft(false)}
              className="px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              {savingDraft ? 'Saving...' : 'Save Draft'}
            </button>
          </div>
        }
      />

      {/* Stepper */}
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4">
        <div className="grid grid-cols-3 gap-4 mb-3">
          {[
            { num: 1, label: 'General Information' },
            { num: 2, label: 'Screening Questions' },
            { num: 3, label: 'Consent & Publish' },
          ].map((s) => (
            <div key={s.num} className="flex items-center gap-2.5">
              <span
                className={`w-6 h-6 rounded-[3px] font-mono-tabular text-xs font-semibold flex items-center justify-center shrink-0 ${
                  step > s.num
                    ? 'bg-[var(--hg-success)] text-white'
                    : step === s.num
                    ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                    : 'bg-[var(--hg-muted)] text-[var(--hg-muted-fg)]'
                }`}
              >
                {step > s.num ? <Check className="w-3.5 h-3.5" /> : s.num}
              </span>
              <span
                className={`text-xs font-semibold ${
                  step === s.num ? 'text-[var(--hg-fg)]' : 'text-[var(--hg-muted-fg)]'
                }`}
              >
                {s.label}
              </span>
            </div>
          ))}
        </div>
        <div className="h-1 bg-[var(--hg-muted)] rounded overflow-hidden">
          <motion.div
            className="h-full bg-[var(--hg-accent)]"
            animate={{ width: `${(step / 3) * 100}%` }}
            transition={{ duration: 0.35 }}
          />
        </div>
      </div>

      {/* Main Wizard + Live Candidate Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">
          <AnimatePresence mode="wait" custom={direction}>
            {step === 1 && (
              <motion.div
                key="wiz-1"
                custom={direction}
                variants={wizardStepVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="space-y-5"
              >
                {/* AI Quick-Fill Bar: Auto Scanner & Auto Mic */}
                <div className="relative overflow-hidden rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4 fancy-card-glow">
                  {jdParsing && <div className="ai-scan-beam" aria-hidden="true" />}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-[var(--hg-accent)]">
                        Auto Role Engine
                      </p>
                      <h3 className="font-serif-display text-lg font-semibold">
                        Speak or Scan JD
                      </h3>
                    </div>
                    {isRecording && (
                      <div className="inline-flex items-end gap-0.5 h-5 px-2.5 py-1 rounded-[4px] bg-[var(--hg-danger-soft)]">
                        <span className="mic-wave-bar" />
                        <span className="mic-wave-bar" />
                        <span className="mic-wave-bar" />
                        <span className="mic-wave-bar" />
                        <span className="ml-1.5 text-[11px] font-mono-tabular font-semibold text-[var(--hg-danger)]">
                          Recording · press Stop when finished
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Upload JD Option */}
                    <div className="p-4 rounded-[8px] border border-dashed border-[var(--hg-border)] bg-[var(--hg-bg)] flex flex-col justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-[4px] bg-[var(--hg-accent-soft)] text-[var(--hg-accent)] flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">Scan JD</p>
                          <p className="text-xs text-[var(--hg-muted-fg)] truncate">
                            {jdFileName || 'PDF, DOCX, TXT → full role'}
                          </p>
                        </div>
                      </div>
                      <input
                        ref={jdFileInputRef}
                        type="file"
                        accept=".pdf,.txt,.md,.doc,.docx"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleJdUpload(file);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={jdParsing}
                        onClick={() => jdFileInputRef.current?.click()}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {jdParsing ? 'Building Role...' : 'Scan JD File'}
                      </button>
                    </div>

                    {/* Mic / Speak Requirement Option */}
                    <div className="p-4 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] flex flex-col justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-9 h-9 rounded-[4px] flex items-center justify-center shrink-0 ${
                            isRecording
                              ? 'bg-[var(--hg-danger)] text-white'
                              : 'bg-[var(--hg-muted)] text-[var(--hg-fg)]'
                          }`}
                        >
                          {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        </div>
                        <div>
                          <p className="text-sm font-semibold">Voice Role Intake</p>
                          <p className="text-xs text-[var(--hg-muted-fg)]">
                            {isRecording
                              ? 'Listening — keeps recording until you press Stop'
                              : 'Speak freely → JD, privacy & questions'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {!isRecording ? (
                          <button
                            type="button"
                            disabled={jdParsing}
                            onClick={() => startMicDictation(false)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[4px] border border-[var(--hg-accent)] text-[var(--hg-accent)] hover:bg-[var(--hg-accent-soft)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            <Mic className="w-3.5 h-3.5" />
                            Start Mic
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => stopMicDictation(false)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[4px] bg-[var(--hg-danger)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <MicOff className="w-3.5 h-3.5" />
                            Stop &amp; Build JD
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setMicOpen((v) => !v)}
                          className="px-3 py-2 rounded-[4px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          {micOpen ? 'Hide' : 'Prompt'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Dictation / Transcript Editor */}
                  {micOpen && (
                    <div className="p-4 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] space-y-2.5">
                      <textarea
                        rows={2}
                        value={dictationText}
                        onChange={(e) => setDictationText(e.target.value)}
                        placeholder="e.g. Senior Data Engineer, Bengaluru Hybrid, Python Spark, 28-38 LPA..."
                        className="w-full px-3 py-2 text-sm rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={jdParsing || !dictationText.trim()}
                          onClick={() => parseDictationOrAudio({ text: dictationText.trim(), mergeMode: false })}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {jdParsing ? 'Generating...' : 'Generate Complete Role'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Form Fields */}
                <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5">
                  {/* Title & Designation */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={`block text-xs font-semibold mb-1 ${highlightedFields.includes('title') ? 'text-[var(--hg-danger)]' : ''}`}>
                        Job Title *
                      </label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => {
                          setTitle(e.target.value);
                          if (e.target.value.trim()) clearHighlight('title');
                        }}
                        placeholder="e.g. Senior Frontend Engineer — Core Workspace"
                        className={`w-full px-3 py-2 text-sm rounded-[3px] border ${fieldRing('title')}`}
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className={`text-xs font-semibold ${highlightedFields.includes('designation') ? 'text-[var(--hg-danger)]' : ''}`}>
                          Designation *
                        </label>
                        <button
                          type="button"
                          onClick={() => setHideDesignation((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--hg-accent)] cursor-pointer"
                        >
                          {hideDesignation ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          {hideDesignation ? 'Hidden' : 'Hide Designation'}
                        </button>
                      </div>
                      <input
                        type="text"
                        value={designation}
                        onChange={(e) => {
                          setDesignation(e.target.value);
                          if (e.target.value.trim()) clearHighlight('designation');
                        }}
                        placeholder="e.g. Senior Software Engineer"
                        className={`w-full px-3 py-2 text-sm rounded-[3px] border ${fieldRing('designation')}`}
                      />
                    </div>
                  </div>

                  {/* Designation suggestion chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {DESIGNATION_CHIPS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setDesignation(d);
                          clearHighlight('designation');
                        }}
                        className="px-2.5 py-1 text-[11px] rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-accent)] cursor-pointer"
                      >
                        {d}
                      </button>
                    ))}
                  </div>

                  {/* Company, Function, Industry */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className={`text-xs font-semibold ${highlightedFields.includes('companyName') ? 'text-[var(--hg-danger)]' : ''}`}>
                          Company Name *
                        </label>
                        <button
                          type="button"
                          onClick={() => setHideCompany((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--hg-accent)] cursor-pointer"
                        >
                          {hideCompany ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          {hideCompany ? 'Confidential' : 'Hide Company'}
                        </button>
                      </div>
                      <input
                        type="text"
                        value={companyName}
                        onChange={(e) => {
                          setCompanyName(e.target.value);
                          if (e.target.value.trim()) clearHighlight('companyName');
                        }}
                        className={`w-full px-3 py-2 text-sm rounded-[3px] border ${fieldRing('companyName')}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-xs font-semibold mb-1 ${highlightedFields.includes('function') ? 'text-[var(--hg-danger)]' : ''}`}>
                        Function *
                      </label>
                      <input
                        type="text"
                        value={fnName}
                        onChange={(e) => {
                          setFnName(e.target.value);
                          if (e.target.value.trim()) clearHighlight('function');
                        }}
                        className={`w-full px-3 py-2 text-sm rounded-[3px] border ${fieldRing('function')}`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Industry</label>
                      <input
                        type="text"
                        value={industry}
                        onChange={(e) => setIndustry(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                      />
                    </div>
                  </div>

                  {/* Type, Work Mode, Openings */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className={`block text-xs font-semibold mb-1 ${highlightedFields.includes('employmentType') ? 'text-[var(--hg-danger)]' : ''}`}>
                        Employment Type
                      </label>
                      <select
                        value={employmentType}
                        onChange={(e) => {
                          setEmploymentType(e.target.value as any);
                          clearHighlight('employmentType');
                        }}
                        className={`w-full px-3 py-2 text-sm rounded-[3px] border ${fieldRing('employmentType')}`}
                      >
                        <option value="Full-time">Full-time</option>
                        <option value="Contract">Contract</option>
                        <option value="Part-time">Part-time</option>
                        <option value="Internship">Internship</option>
                      </select>
                    </div>
                    <div>
                      <label className={`block text-xs font-semibold mb-1 ${highlightedFields.includes('workMode') ? 'text-[var(--hg-danger)]' : ''}`}>
                        Work Mode
                      </label>
                      <select
                        value={workMode}
                        onChange={(e) => {
                          setWorkMode(e.target.value as any);
                          clearHighlight('workMode');
                        }}
                        className={`w-full px-3 py-2 text-sm rounded-[3px] border ${fieldRing('workMode')}`}
                      >
                        <option value="Hybrid">Hybrid</option>
                        <option value="On-site">On-site</option>
                        <option value="Remote">Remote</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Openings</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={openings}
                        onChange={(e) => setOpenings(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
                      />
                    </div>
                  </div>

                  {/* Locations */}
                  <div className="space-y-2">
                    <label className={`block text-xs font-semibold ${highlightedFields.includes('locations') ? 'text-[var(--hg-danger)]' : ''}`}>
                      Locations *
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        list="hg-city-list"
                        value={locInput}
                        onChange={(e) => setLocInput(e.target.value)}
                        placeholder="Add city or office hub..."
                        className={`flex-1 px-3 py-2 text-sm rounded-[3px] border ${fieldRing('locations')}`}
                      />
                      <datalist id="hg-city-list">
                        {CITY_AUTOCOMPLETE.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                      <button
                        type="button"
                        onClick={() => {
                          if (locInput.trim() && !locations.includes(locInput.trim())) {
                            setLocations((p) => [...p, locInput.trim()]);
                            setLocInput('');
                            clearHighlight('locations');
                          }
                        }}
                        className="px-3.5 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {locations.map((loc) => (
                        <span
                          key={loc}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-xs"
                        >
                          {loc}
                          <button
                            type="button"
                            onClick={() => setLocations((p) => p.filter((x) => x !== loc))}
                            className="text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Experience & Budget Range */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-t border-[var(--hg-border)] pt-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className={highlightedFields.includes('experience') ? 'text-[var(--hg-danger)]' : ''}>
                          Experience Range
                        </span>
                        <span className="font-mono-tabular text-[var(--hg-accent)]">
                          {minExp}–{maxExp} years
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={minExp}
                          onChange={(e) => {
                            setMinExp(Number(e.target.value));
                            clearHighlight('experience');
                          }}
                          className={`px-3 py-1.5 text-sm rounded-[3px] border font-mono-tabular ${fieldRing('experience')}`}
                        />
                        <input
                          type="number"
                          min={minExp}
                          max={35}
                          value={maxExp}
                          onChange={(e) => {
                            setMaxExp(Number(e.target.value));
                            clearHighlight('experience');
                          }}
                          className={`px-3 py-1.5 text-sm rounded-[3px] border font-mono-tabular ${fieldRing('experience')}`}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className={highlightedFields.includes('salary') ? 'text-[var(--hg-danger)]' : ''}>
                          Budget Range (LPA)
                        </span>
                        <button
                          type="button"
                          onClick={() => setHideBudget((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--hg-accent)] cursor-pointer"
                        >
                          {hideBudget ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          {hideBudget ? 'Hidden' : 'Hide Budget'}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={minSalary}
                          onChange={(e) => {
                            setMinSalary(Number(e.target.value));
                            clearHighlight('salary');
                          }}
                          className={`px-3 py-1.5 text-sm rounded-[3px] border font-mono-tabular ${fieldRing('salary')}`}
                        />
                        <input
                          type="number"
                          min={minSalary}
                          max={250}
                          value={maxSalary}
                          onChange={(e) => {
                            setMaxSalary(Number(e.target.value));
                            clearHighlight('salary');
                          }}
                          className={`px-3 py-1.5 text-sm rounded-[3px] border font-mono-tabular ${fieldRing('salary')}`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Education & Skills */}
                  <div className="space-y-3">
                    <div>
                      <label className={`block text-xs font-semibold mb-1 ${highlightedFields.includes('education') ? 'text-[var(--hg-danger)]' : ''}`}>
                        Education Qualification
                      </label>
                      <input
                        type="text"
                        value={education}
                        onChange={(e) => {
                          setEducation(e.target.value);
                          clearHighlight('education');
                        }}
                        className={`w-full px-3 py-2 text-sm rounded-[3px] border ${fieldRing('education')}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-xs font-semibold mb-1 ${highlightedFields.includes('skills') ? 'text-[var(--hg-danger)]' : ''}`}>
                        Required Skills *
                      </label>
                      <div className="flex gap-2 mb-2">
                        <input
                          type="text"
                          value={skillInput}
                          onChange={(e) => setSkillInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (skillInput.trim() && !skills.includes(skillInput.trim())) {
                                setSkills((p) => [...p, skillInput.trim()]);
                                setSkillInput('');
                                clearHighlight('skills');
                              }
                            }
                          }}
                          placeholder="Add skill and press Enter..."
                          className={`flex-1 px-3 py-2 text-sm rounded-[3px] border ${fieldRing('skills')}`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (skillInput.trim() && !skills.includes(skillInput.trim())) {
                              setSkills((p) => [...p, skillInput.trim()]);
                              setSkillInput('');
                              clearHighlight('skills');
                            }
                          }}
                          className="px-3.5 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {SKILL_SUGGESTIONS.filter((s) => !skills.includes(s)).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => {
                              setSkills((p) => [...p, s]);
                              clearHighlight('skills');
                            }}
                            className="px-2 py-0.5 text-[11px] rounded-[3px] border border-dashed border-[var(--hg-border)] text-[var(--hg-muted-fg)] hover:border-[var(--hg-accent)] cursor-pointer"
                          >
                            + {s}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {skills.map((s) => (
                          <span
                            key={s}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] bg-[var(--hg-muted)] text-xs font-medium"
                          >
                            {s}
                            <button
                              type="button"
                              onClick={() => setSkills((p) => p.filter((x) => x !== s))}
                              className="text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Job Description + Generate with AI */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className={`text-xs font-semibold ${highlightedFields.includes('description') ? 'text-[var(--hg-danger)]' : ''}`}>
                        Job Description *
                      </label>
                      <button
                        type="button"
                        disabled={generatingAi}
                        onClick={handleGenerateDescription}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-[var(--hg-accent)] text-[var(--hg-accent)] hover:bg-[var(--hg-accent-soft)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {generatingAi ? 'Drafting with AI...' : 'Generate with AI'}
                      </button>
                    </div>
                    <textarea
                      rows={8}
                      value={description}
                      onChange={(e) => {
                        setDescription(e.target.value);
                        if (e.target.value.trim().length > 20) clearHighlight('description');
                      }}
                      placeholder="Outline role summary, key responsibilities, requirements, and benefits..."
                      className={`w-full px-3 py-2 text-sm rounded-[3px] border ${fieldRing('description')}`}
                    />
                  </div>

                  {/* Posting Type (Free during launch) */}
                  <div className="border-t border-[var(--hg-border)] pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setPostingType('standard')}
                      className={`text-left p-4 rounded-[8px] border cursor-pointer ${
                        postingType === 'standard'
                          ? 'border-[var(--hg-primary)] bg-[var(--hg-primary-soft)]/50'
                          : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                      }`}
                    >
                      <p className="text-sm font-semibold">Standard Posting (Free)</p>
                      <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                        Listed in the main job feed and nearby commute map.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPostingType('premium')}
                      className={`text-left p-4 rounded-[8px] border cursor-pointer ${
                        postingType === 'premium'
                          ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)]'
                          : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold">Featured Listing (Free)</p>
                        <span className="font-mono-tabular text-[11px] font-semibold text-[var(--hg-accent)]">
                          Free for now
                        </span>
                      </div>
                      <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                        Higher visibility above standard listings during launch.
                      </p>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="wiz-2"
                custom={direction}
                variants={wizardStepVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hg-border)] pb-4">
                  <div>
                    <h3 className="font-serif-display text-lg font-semibold">
                      Screening Questions ({questions.length}/10)
                    </h3>
                    <p className="text-xs text-[var(--hg-muted-fg)]">
                      Optional. Must-have mismatches are flagged in the pipeline without auto-rejecting candidates.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={suggestingQuestions}
                    onClick={handleSuggestQuestions}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[3px] border border-[var(--hg-accent)] text-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {suggestingQuestions ? 'Suggesting...' : 'Suggest questions with AI'}
                  </button>
                </div>

                {/* Add Question Form */}
                <div className="p-4 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={qPrompt}
                      onChange={(e) => setQPrompt(e.target.value)}
                      placeholder="Question prompt..."
                      className="sm:col-span-2 px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                    />
                    <select
                      value={qType}
                      onChange={(e) => setQType(e.target.value as QuestionType)}
                      className="px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                    >
                      <option value="yes_no">Yes / No</option>
                      <option value="short_text">Short Text</option>
                      <option value="number">Number</option>
                      <option value="single_choice">Single Choice</option>
                      <option value="multiple_choice">Multiple Choice</option>
                    </select>
                  </div>

                  {(qType === 'single_choice' || qType === 'multiple_choice') && (
                    <input
                      type="text"
                      value={qOptions}
                      onChange={(e) => setQOptions(e.target.value)}
                      placeholder="Comma-separated options (e.g. PostgreSQL, MySQL, MongoDB)"
                      className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-4">
                      <input
                        type="text"
                        value={qPreferred}
                        onChange={(e) => setQPreferred(e.target.value)}
                        placeholder="Preferred answer (optional)"
                        className="px-3 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                      />
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={qMustHave}
                          onChange={(e) => setQMustHave(e.target.checked)}
                        />
                        Must-have requirement
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={addQuestion}
                      disabled={!qPrompt.trim() || questions.length >= 10}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Question
                    </button>
                  </div>
                </div>

                {/* Question List */}
                <div className="divide-y divide-[var(--hg-border)]">
                  {questions.length === 0 ? (
                    <p className="text-xs text-[var(--hg-muted-fg)] py-4 text-center">
                      No screening questions added yet. You can proceed directly to Consent & Publish.
                    </p>
                  ) : (
                    questions.map((q, idx) => (
                      <div key={q.id} className="py-3 flex items-start justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold">
                            {idx + 1}. {q.prompt}
                          </p>
                          <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                            Type: {q.type}
                            {q.preferredAnswer ? ` · Preferred: ${q.preferredAnswer}` : ''}
                            {q.mustHave ? ' · Must-have flag' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, -1)}
                            className="p-1.5 rounded-[3px] border border-[var(--hg-border)] cursor-pointer"
                            aria-label="Move up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, 1)}
                            className="p-1.5 rounded-[3px] border border-[var(--hg-border)] cursor-pointer"
                            aria-label="Move down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setQuestions((prev) => prev.filter((item) => item.id !== q.id))
                            }
                            className="p-1.5 rounded-[3px] border border-[var(--hg-border)] text-[var(--hg-danger)] cursor-pointer"
                            aria-label="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="wiz-3"
                custom={direction}
                variants={wizardStepVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-6"
              >
                {/* Collapsible Summary */}
                <div className="border-b border-[var(--hg-border)] pb-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-serif-display text-lg font-semibold">
                      Review Mandate Summary
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSummaryOpen((v) => !v)}
                      className="text-xs font-semibold text-[var(--hg-accent)] cursor-pointer"
                    >
                      {summaryOpen ? 'Collapse' : 'Expand'}
                    </button>
                  </div>
                  {summaryOpen && (
                    <div className="mt-4 space-y-3 text-xs">
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <p className="font-semibold text-sm text-[var(--hg-fg)]">
                            {title || 'Untitled Role'}
                          </p>
                          <p className="text-[var(--hg-muted-fg)]">
                            {companyName} {hideCompany ? '(Hidden to candidates)' : ''} ·{' '}
                            {locations.join(', ')} · {workMode}
                          </p>
                          <p className="font-mono-tabular mt-1">
                            ₹{minSalary}–{maxSalary} LPA {hideBudget ? '(Hidden)' : ''} · {minExp}–{maxExp} yrs · {postingType}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDirection(-1);
                            setStep(1);
                          }}
                          className="text-[var(--hg-accent)] font-semibold hover:underline cursor-pointer"
                        >
                          Edit Step 1
                        </button>
                      </div>
                      <div className="flex justify-between items-center pt-2 border-t border-[var(--hg-border)]">
                        <span>Screening Questions: {questions.length} configured</span>
                        <button
                          type="button"
                          onClick={() => {
                            setDirection(-1);
                            setStep(2);
                          }}
                          className="text-[var(--hg-accent)] font-semibold hover:underline cursor-pointer"
                        >
                          Edit Step 2
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Mandatory Consent Box */}
                <div className="p-4 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] space-y-3">
                  <label className="flex items-start gap-3 text-xs leading-relaxed cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong>Mandatory Authorization & Compliance Consent:</strong> I confirm this mandate represents an active, authorized hiring requirement, all compensation and role disclosures comply with Hireginie Job Board fairness standards, and candidate screening data will be reviewed solely for recruitment purposes.
                    </span>
                  </label>
                </div>

                {isAtLiveLimit && (
                  <div className="p-3.5 rounded-[8px] border border-[var(--hg-danger)]/40 bg-[var(--hg-danger-soft)]/40 flex items-start gap-2.5 text-xs text-[var(--hg-fg)]">
                    <AlertCircle className="w-4 h-4 text-[var(--hg-danger)] shrink-0 mt-0.5" />
                    <p>
                      <span className="font-semibold">Live job limit reached ({liveJobCount}/{maxLiveJobs}).</span>{' '}
                      You can keep up to {maxLiveJobs} live jobs at a time on your account. Click <span className="font-semibold">Save Draft</span> to keep this mandate, or pause, close, or delete one of your live jobs in My Jobs before publishing live.
                    </p>
                  </div>
                )}

                <div className="flex justify-end gap-2.5">
                  {isAtLiveLimit && (
                    <button
                      type="button"
                      disabled={savingDraft || !title.trim()}
                      onClick={() => saveDraft(false)}
                      className="px-5 py-2.5 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      {savingDraft ? 'Saving...' : 'Save as Draft'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!consentAccepted || !step1Valid || publishing || isAtLiveLimit}
                    onClick={handlePublish}
                    className="px-6 py-2.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    {publishing ? 'Publishing Job...' : 'Confirm Consent & Publish Live'}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Wizard Navigation */}
          <div className="mt-4 flex items-center justify-between">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setDirection(-1);
                  setStep((s) => s - 1);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
            ) : (
              <div />
            )}
            {step < 3 && (
              <button
                type="button"
                onClick={async () => {
                  await saveDraft(true, step + 1);
                  setDirection(1);
                  setStep((s) => s + 1);
                }}
                disabled={step === 1 && !step1Valid}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold disabled:opacity-45 cursor-pointer"
              >
                <span>Next Step</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Live Candidate-View Preview Panel */}
        <aside className="lg:col-span-4 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4 lg:sticky lg:top-24">
          <div className="border-b border-[var(--hg-border)] pb-3 flex items-center justify-between">
            <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[var(--hg-accent)]">
              Live Candidate Preview
            </span>
            <span className="text-[11px] text-[var(--hg-muted-fg)]">{workMode}</span>
          </div>
          <div>
            <p className="text-xs text-[var(--hg-muted-fg)]">
              {hideCompany ? 'Confidential Company' : companyName || 'Company Name'} ·{' '}
              {hideDesignation ? 'Confidential Role' : designation || 'Designation'}
            </p>
            <h4 className="font-serif-display text-xl font-semibold mt-1">
              {title || 'Your Job Title Preview'}
            </h4>
          </div>
          <div className="text-xs font-mono-tabular space-y-1 text-[var(--hg-muted-fg)]">
            <p>{locations.join(', ') || 'Location'}</p>
            <p>
              {minExp}–{maxExp} yrs ·{' '}
              {hideBudget ? 'Not Disclosed' : `₹${minSalary}–${maxSalary} LPA`}
            </p>
          </div>
          <p className="text-xs text-[var(--hg-muted-fg)]">
            {skills.slice(0, 6).join(' · ') || 'Skills appear here'}
          </p>
          <div className="border-t border-[var(--hg-border)] pt-3 text-xs text-[var(--hg-fg)] line-clamp-6 whitespace-pre-wrap">
            {description || 'Job description preview updates as you type or generate with AI...'}
          </div>
        </aside>
      </div>

      {/* Red Missing Mandatory Information Modal Popup */}
      {missingPopupOpen && missingFields.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="missing-jd-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55"
        >
          <div className="w-full max-w-lg rounded-[10px] border-2 border-[var(--hg-danger)] bg-[var(--hg-surface)] shadow-float overflow-hidden">
            <div className="bg-[var(--hg-danger)] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <h3 id="missing-jd-title" className="font-serif-display text-lg font-semibold">
                  You Have Missed Mandatory Information
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMissingPopupOpen(false)}
                aria-label="Close missing information popup"
                className="p-1 rounded-[3px] hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-sm font-medium text-[var(--hg-fg)]">
                {missingMessage ||
                  'You have missed some required job details. Please tell me about the missing items below by speaking or typing.'}
              </p>

              <div className="rounded-[8px] border border-[var(--hg-danger)]/40 bg-[var(--hg-danger-soft)] p-3.5 space-y-2 max-h-56 overflow-y-auto">
                {missingFields.map((key) => {
                  const meta = FIELD_META[key] || { label: key, hint: 'Required job field' };
                  return (
                    <div key={key} className="text-xs">
                      <p className="font-semibold text-[var(--hg-danger)]">
                        • Missed: {meta.label}
                      </p>
                      <p className="text-[var(--hg-fg)]/80 pl-3">{meta.hint}</p>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold">
                  Type or paste missing details directly (optional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={followupAnswer}
                    onChange={(e) => setFollowupAnswer(e.target.value)}
                    placeholder="e.g. Location is Bengaluru Hybrid, 4-6 yrs exp, hide budget..."
                    className="flex-1 px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <button
                    type="button"
                    disabled={jdParsing || !followupAnswer.trim()}
                    onClick={async () => {
                      const combined = [dictationText.trim(), followupAnswer.trim()]
                        .filter(Boolean)
                        .join('\n');
                      setDictationText(combined);
                      setFollowupAnswer('');
                      await parseDictationOrAudio({ text: combined, mergeMode: true });
                    }}
                    className="px-3.5 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {jdParsing ? 'Updating...' : 'Apply Text'}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[var(--hg-border)]">
                <button
                  type="button"
                  onClick={() => setMissingPopupOpen(false)}
                  className="px-4 py-2 rounded-[3px] border border-[var(--hg-danger)] text-[var(--hg-danger)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Fill Manually
                </button>
                {!isRecording ? (
                  <button
                    type="button"
                    disabled={jdParsing}
                    onClick={() => startMicDictation(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-danger)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    Speak Missing Details
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => stopMicDictation(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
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
    </div>
  );
}
