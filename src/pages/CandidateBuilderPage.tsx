import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Briefcase,
  Check,
  Github,
  GraduationCap,
  Linkedin,
  Plus,
  SkipForward,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { callAiEndpoint, callRpc, fetchGithubRepos } from '../lib/api';
import { wizardStepVariants } from '../lib/motion';
import { RollingNumber, SectionHeader, SuccessCheckmark } from '../components/ui/EditorialPrimitives';
import { ResumeParserPanel, type ResumeApplyOptions } from '../components/ResumeParserPanel';
import type { CandidateProfile, ParsedResumeResult, ProjectItem } from '../types';

const NOTICE_OPTIONS = [
  { label: 'Immediate', days: 0 },
  { label: '15 Days', days: 15 },
  { label: '30 Days', days: 30 },
  { label: '45 Days', days: 45 },
  { label: '60 Days', days: 60 },
  { label: '90 Days', days: 90 },
];

const WORK_MODES = ['On-site', 'Hybrid', 'Remote'];
const CITY_SUGGESTIONS = ['Bengaluru', 'Mumbai', 'Hyderabad', 'Pune', 'Delhi NCR', 'Chennai'];

export function CandidateBuilderPage({
  initialStep = 1,
  onComplete,
}: {
  initialStep?: number;
  onComplete: () => void;
}) {
  const { user, profile, setProfile, setUser } = useAuth();
  const { pushToast } = useToast();

  const [step, setStep] = useState(initialStep);
  const [direction, setDirection] = useState(1);
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(false);

  // Form state initialized from profile
  const [fullName, setFullName] = useState(profile?.fullName || user?.name || '');
  const [email] = useState(profile?.email || user?.email || '');
  const [mobile, setMobile] = useState(profile?.mobile || '');
  const [city, setCity] = useState(profile?.city || '');
  const [headline, setHeadline] = useState(profile?.headline || '');
  const [summary, setSummary] = useState(profile?.summary || '');
  const [totalExperience, setTotalExperience] = useState(profile?.totalExperience || 0);
  const [skills, setSkills] = useState<string[]>(profile?.skills || []);
  const [skillInput, setSkillInput] = useState('');
  const [projects, setProjects] = useState<ProjectItem[]>(profile?.projects || []);
  const [experience, setExperience] = useState(profile?.experience || []);
  const [education, setEducation] = useState(profile?.education || []);
  const [autofillSources, setAutofillSources] = useState<
    Record<string, 'resume' | 'github' | 'linkedin' | 'manual'>
  >(profile?.autofillSources || {});

  const generalFormRef = useRef<HTMLDivElement | null>(null);
  const [step1SkillInput, setStep1SkillInput] = useState('');

  // Quick manual experience & education add inputs in Step 1
  const [expRole, setExpRole] = useState('');
  const [expCompany, setExpCompany] = useState('');
  const [expPeriod, setExpPeriod] = useState('');
  const [expSummary, setExpSummary] = useState('');
  const [eduDegree, setEduDegree] = useState('');
  const [eduInstitution, setEduInstitution] = useState('');
  const [eduYear, setEduYear] = useState('');

  // Step 2 GitHub & LinkedIn state
  const [githubUser, setGithubUser] = useState(profile?.githubUsername || '');
  const [ghLoading, setGhLoading] = useState(false);
  const [ghRepos, setGhRepos] = useState<ProjectItem[]>([]);
  const [ghLanguages, setGhLanguages] = useState<string[]>([]);
  const [selectedGhIds, setSelectedGhIds] = useState<string[]>([]);

  const [linkedinUrl, setLinkedinUrl] = useState(profile?.linkedinUrl || '');
  const [linkedinText, setLinkedinText] = useState('');
  const [parsingLinkedin, setParsingLinkedin] = useState(false);

  // Manual project builder
  const [projTitle, setProjTitle] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projStack, setProjStack] = useState('');
  const [projUrl, setProjUrl] = useState('');

  // Step 3 Photo & Career details
  const [photoDataUrl, setPhotoDataUrl] = useState(profile?.photoDataUrl || '');
  const [currentCtc, setCurrentCtc] = useState(profile?.currentCtc || 18);
  const [expectedCtc, setExpectedCtc] = useState(profile?.expectedCtc || 24);
  const [noticePeriodDays, setNoticePeriodDays] = useState(profile?.noticePeriodDays ?? 0);
  const [servingNotice, setServingNotice] = useState(profile?.servingNotice || false);
  const [lastWorkingDay, setLastWorkingDay] = useState(profile?.lastWorkingDay || '');
  const [isLaidOff, setIsLaidOff] = useState(profile?.isLaidOff ?? true);
  const [previousMnc, setPreviousMnc] = useState(profile?.previousMnc || '');
  const [preferredModes, setPreferredModes] = useState<string[]>(
    profile?.preferredModes?.length ? profile.preferredModes : ['Hybrid']
  );
  const [preferredCities, setPreferredCities] = useState<string[]>(
    profile?.preferredCities?.length ? profile.preferredCities : ['Bengaluru']
  );
  const [relocate, setRelocate] = useState(profile?.relocate ?? false);
  const [mobileError, setMobileError] = useState('');

  const hikePercent =
    currentCtc > 0 ? Math.round(((expectedCtc - currentCtc) / currentCtc) * 100) : 0;

  const mergeSkills = (incoming: string[]) => {
    const existingLower = new Set(skills.map((s) => s.toLowerCase()));
    const next = [...skills];
    for (const s of incoming) {
      if (s.trim() && !existingLower.has(s.trim().toLowerCase())) {
        existingLower.add(s.trim().toLowerCase());
        next.push(s.trim());
      }
    }
    setSkills(next);
  };

  const applyParsedData = (
    parsed: ParsedResumeResult,
    source: 'resume' | 'linkedin',
    options: ResumeApplyOptions = {
      mode: 'merge',
      includeIdentity: true,
      includeSummary: true,
      includeNoticePeriod: true,
    }
  ) => {
    const nextSources = { ...autofillSources };
    const isReplace = options.mode === 'replace';

    if (options.includeIdentity) {
      if (parsed.fullName.value) {
        setFullName(parsed.fullName.value);
        nextSources.fullName = source;
      }
      if (parsed.mobile.value && (isReplace || !mobile)) {
        setMobile(parsed.mobile.value);
        nextSources.mobile = source;
      }
      if (parsed.city.value) {
        setCity(parsed.city.value);
        nextSources.city = source;
      }
    }

    if (options.includeSummary) {
      if (parsed.headline.value) {
        setHeadline(parsed.headline.value);
        nextSources.headline = source;
      }
      if (parsed.summary.value) {
        setSummary(parsed.summary.value);
        nextSources.summary = source;
      }
      if (parsed.totalExperience.value > 0) {
        setTotalExperience(parsed.totalExperience.value);
        nextSources.totalExperience = source;
      }
    }

    if (options.includeNoticePeriod) {
      if (
        parsed.noticePeriodDays?.confidence > 0 ||
        parsed.servingNotice?.confidence > 0 ||
        parsed.noticeSummary?.value
      ) {
        setNoticePeriodDays(parsed.noticePeriodDays.value);
        setServingNotice(
          parsed.servingNotice.confidence > 0
            ? parsed.servingNotice.value
            : parsed.noticePeriodDays.value > 0
        );
      }
      if (parsed.lastWorkingDay?.value) {
        setLastWorkingDay(parsed.lastWorkingDay.value);
      }
    }

    if (parsed.skills.value.length > 0) {
      if (isReplace) {
        const seen = new Set<string>();
        const deduped: string[] = [];
        for (const s of parsed.skills.value) {
          const clean = s.trim();
          if (clean && !seen.has(clean.toLowerCase())) {
            seen.add(clean.toLowerCase());
            deduped.push(clean);
          }
        }
        setSkills(deduped);
      } else {
        mergeSkills(parsed.skills.value);
      }
      nextSources.skills = source;
    }

    if (parsed.experience.value.length > 0) {
      const mappedExp = parsed.experience.value.map((e, i) => ({
        id: `exp_${source}_${Date.now()}_${i}`,
        ...e,
        source,
      }));
      if (isReplace) {
        setExperience(mappedExp);
      } else {
        setExperience((prev) => {
          const existingKeys = new Set(
            prev.map((x) => `${x.role.toLowerCase()}::${x.company.toLowerCase()}`)
          );
          const fresh = mappedExp.filter(
            (x) => !existingKeys.has(`${x.role.toLowerCase()}::${x.company.toLowerCase()}`)
          );
          return [...prev, ...fresh];
        });
      }
      nextSources.experience = source;
    }

    if (parsed.education.value.length > 0) {
      const mappedEdu = parsed.education.value.map((e, i) => ({
        id: `edu_${source}_${Date.now()}_${i}`,
        ...e,
      }));
      if (isReplace) {
        setEducation(mappedEdu);
      } else {
        setEducation((prev) => {
          const existingKeys = new Set(
            prev.map((x) => `${x.degree.toLowerCase()}::${x.institution.toLowerCase()}`)
          );
          const fresh = mappedEdu.filter(
            (x) => !existingKeys.has(`${x.degree.toLowerCase()}::${x.institution.toLowerCase()}`)
          );
          return [...prev, ...fresh];
        });
      }
    }

    if (parsed.projects.value.length > 0) {
      const mappedProj = parsed.projects.value.map((p, i) => ({
        id: `proj_${source}_${Date.now()}_${i}`,
        ...p,
        source,
      }));
      if (isReplace) {
        setProjects(mappedProj);
      } else {
        const existingTitles = new Set(projects.map((p) => p.title.toLowerCase()));
        const fresh = mappedProj.filter((p) => !existingTitles.has(p.title.toLowerCase()));
        setProjects((prev) => [...prev, ...fresh]);
      }
    }

    setAutofillSources(nextSources);
  };

  const handleAddManualExperience = () => {
    if (!expRole.trim() || !expCompany.trim()) return;
    setExperience((prev) => [
      ...prev,
      {
        id: `exp_man_${Date.now()}`,
        role: expRole.trim(),
        company: expCompany.trim(),
        period: expPeriod.trim() || 'Recent',
        summary: expSummary.trim(),
        source: 'manual',
      },
    ]);
    setExpRole('');
    setExpCompany('');
    setExpPeriod('');
    setExpSummary('');
  };

  const handleAddManualEducation = () => {
    if (!eduDegree.trim()) return;
    setEducation((prev) => [
      ...prev,
      {
        id: `edu_man_${Date.now()}`,
        degree: eduDegree.trim(),
        institution: eduInstitution.trim(),
        year: eduYear.trim(),
      },
    ]);
    setEduDegree('');
    setEduInstitution('');
    setEduYear('');
  };

  const handleGithubFetch = async () => {
    if (!githubUser.trim()) return;
    setGhLoading(true);
    try {
      const res = await fetchGithubRepos(githubUser.trim());
      setGhRepos(res.repos);
      setGhLanguages(res.languages);
      setSelectedGhIds(res.repos.slice(0, 3).map((r) => r.id));
      pushToast({
        title: `Loaded ${res.repos.length} repositories from @${res.username}`,
        variant: 'success',
      });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setGhLoading(false);
    }
  };

  const handleImportSelectedGithub = () => {
    const existingTitles = new Set(projects.map((p) => p.title.toLowerCase()));
    const picked = ghRepos
      .filter((r) => selectedGhIds.includes(r.id))
      .filter((r) => !existingTitles.has(r.title.toLowerCase()));
    if (picked.length > 0) {
      setProjects((prev) => [...prev, ...picked]);
    }
    mergeSkills(ghLanguages);
    setAutofillSources((s) => ({ ...s, projects: 'github' }));
    pushToast({ title: `Imported ${picked.length} GitHub project(s)`, variant: 'success' });
  };

  const handleLinkedinImport = async () => {
    if (!linkedinText.trim()) return;
    setParsingLinkedin(true);
    try {
      const parsed = await callAiEndpoint<ParsedResumeResult>('/api/ai/parse-linkedin', {
        rawText: linkedinText.trim(),
      });
      applyParsedData(parsed, 'linkedin');
      pushToast({ title: 'LinkedIn export parsed and merged', variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setParsingLinkedin(false);
    }
  };

  const handleAddManualProject = () => {
    if (!projTitle.trim()) return;
    const item: ProjectItem = {
      id: `proj_man_${Date.now()}`,
      title: projTitle.trim(),
      description: projDesc.trim() || 'Custom engineering project',
      techStack: projStack
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      url: projUrl.trim(),
      source: 'manual',
    };
    setProjects((prev) => [...prev, item]);
    setProjTitle('');
    setProjDesc('');
    setProjStack('');
    setProjUrl('');
  };

  const moveProject = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= projects.length) return;
    const copy = [...projects];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setProjects(copy);
  };

  const handlePhotoSelect = (file: File) => {
    if (file.size > 3 * 1024 * 1024) {
      pushToast({ title: 'Photo must be under 3 MB', variant: 'warning' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const buildProfilePayload = () => ({
    fullName: fullName.trim(),
    email,
    mobile: mobile.trim(),
    city: city.trim(),
    headline: headline.trim(),
    summary: summary.trim(),
    totalExperience: Number(totalExperience || 0),
    skills,
    experience,
    education,
    projects,
    githubUsername: githubUser.trim(),
    linkedinUrl: linkedinUrl.trim(),
    autofillSources,
    photoDataUrl,
    currentCtc,
    expectedCtc,
    noticePeriodDays,
    servingNotice,
    lastWorkingDay,
    isLaidOff,
    previousMnc: previousMnc.trim(),
    preferredModes,
    preferredCities,
    relocate,
  });

  const saveStepProgress = async (currentStep: number, finalize = false) => {
    if (finalize) {
      if (!fullName.trim() || mobile.replace(/\D/g, '').length < 7) {
        setMobileError('Please enter your Full Name (Step 1) and a valid Mobile Number.');
        return false;
      }
    }
    setMobileError('');
    setSaving(true);
    try {
      const res = await callRpc<{ profile: CandidateProfile; user?: any }>('profile.saveStep', {
        step: currentStep,
        finalize,
        data: buildProfilePayload(),
      });
      setProfile(res.profile);
      if (res.user) setUser(res.user);
      return true;
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleNext = async () => {
    await saveStepProgress(step, false);
    setDirection(1);
    setStep((s) => Math.min(3, s + 1));
  };

  const handleBack = () => {
    setDirection(-1);
    setStep((s) => Math.max(1, s - 1));
  };

  const handleSkip = async () => {
    setSaving(true);
    try {
      const res = await callRpc<{ profile: CandidateProfile; user?: any }>('profile.skipStep', {
        step,
      });
      setProfile(res.profile);
      if (res.user) setUser(res.user);
      if (step < 3) {
        setDirection(1);
        setStep(step + 1);
      } else {
        onComplete();
      }
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleFinalize = async () => {
    const ok = await saveStepProgress(3, true);
    if (ok) {
      setCompleted(true);
      window.setTimeout(() => onComplete(), 1300);
    }
  };

  if (completed) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-4">
        <SuccessCheckmark size={64} />
        <h2 className="font-serif-display text-3xl font-semibold text-[var(--hg-fg)]">
          Candidate Dossier Saved
        </h2>
        <p className="text-sm text-[var(--hg-muted-fg)]">
          Your profile completeness is now {profile?.completeness ?? 85}%. Redirecting to Discover...
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      <SectionHeader
        index={`0${step}`}
        title="Profile Builder"
        subtitle="Auto-fill via resume/voice or edit below."
      />

      {/* Animated 3-step Progress Indicator */}
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4">
        <div className="grid grid-cols-3 gap-4 mb-3">
          {[
            { num: 1, title: 'General & Resume' },
            { num: 2, title: 'GitHub & LinkedIn' },
            { num: 3, title: 'Photo & Career' },
          ].map((s) => {
            const active = step === s.num;
            const done = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  setDirection(s.num > step ? 1 : -1);
                  setStep(s.num);
                }}
                className="text-left flex items-center gap-2.5 cursor-pointer"
              >
                <span
                  className={`w-6 h-6 rounded-[3px] font-mono-tabular text-xs font-semibold flex items-center justify-center shrink-0 ${
                    done
                      ? 'bg-[var(--hg-success)] text-white'
                      : active
                      ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                      : 'bg-[var(--hg-muted)] text-[var(--hg-muted-fg)]'
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5" /> : s.num}
                </span>
                <span
                  className={`text-xs font-semibold truncate ${
                    active ? 'text-[var(--hg-fg)]' : 'text-[var(--hg-muted-fg)]'
                  }`}
                >
                  {s.title}
                </span>
              </button>
            );
          })}
        </div>
        <div className="h-1 w-full bg-[var(--hg-muted)] rounded overflow-hidden">
          <motion.div
            className="h-full bg-[var(--hg-accent)]"
            animate={{ width: `${(step / 3) * 100}%` }}
            transition={{ duration: 0.35 }}
          />
        </div>
      </div>

      {/* Step Panels */}
      <AnimatePresence mode="wait" custom={direction}>
        {step === 1 && (
          <motion.div
            key="step-1"
            custom={direction}
            variants={wizardStepVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="space-y-6"
          >
            <ResumeParserPanel
              onApplyParsed={(parsed, options) => applyParsedData(parsed, 'resume', options)}
              onSwitchManual={() =>
                generalFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            />

            {/* General Info Form */}
            <div
              ref={generalFormRef}
              className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-4"
            >
              <div className="border-b border-[var(--hg-border)] pb-3">
                <h3 className="font-serif-display text-lg font-semibold">
                  Core Identity
                </h3>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Auto-populated & editable.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold">Full Name *</label>
                    {autofillSources.fullName && (
                      <span className="text-[11px] font-mono-tabular text-[var(--hg-accent)]">
                        Autofilled ({autofillSources.fullName}) · Editable
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Email (Verified)</label>
                  <input
                    type="email"
                    value={email}
                    readOnly
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-muted)] text-[var(--hg-muted-fg)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Mobile Number (with country code) *
                  </label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="+91 98450 11234"
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold">Current City</label>
                    {autofillSources.city && (
                      <span className="text-[11px] font-mono-tabular text-[var(--hg-accent)]">
                        Autofilled · Editable
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Bengaluru"
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="sm:col-span-3">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold">Professional Headline</label>
                    {autofillSources.headline && (
                      <span className="text-[11px] font-mono-tabular text-[var(--hg-accent)]">
                        Autofilled · Editable
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="e.g. Senior Frontend Engineer · TypeScript & React"
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Total Experience (yrs)</label>
                  <input
                    type="number"
                    min={0}
                    max={45}
                    step={0.5}
                    value={totalExperience}
                    onChange={(e) => setTotalExperience(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold">Professional Summary</label>
                  {autofillSources.summary && (
                    <span className="text-[11px] font-mono-tabular text-[var(--hg-accent)]">
                      Autofilled · Editable
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Concise overview of architecture ownership, domains, and outcomes..."
                  className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
              </div>
            </div>

            {/* Extracted Key Skills & Work Experience Editor */}
            <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-6">
              {/* Key Skills */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif-display text-lg font-semibold">
                      Skills ({skills.length})
                    </h3>
                    <p className="text-xs text-[var(--hg-muted-fg)]">
                      Synced with AI scanner.
                    </p>
                  </div>
                  {autofillSources.skills && (
                    <span className="text-[11px] font-mono-tabular text-[var(--hg-accent)]">
                      Source: {autofillSources.skills}
                    </span>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={step1SkillInput}
                    onChange={(e) => setStep1SkillInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (step1SkillInput.trim()) {
                          mergeSkills([step1SkillInput.trim()]);
                          setStep1SkillInput('');
                        }
                      }
                    }}
                    placeholder="Add a skill (press Enter)..."
                    className="flex-1 px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (step1SkillInput.trim()) {
                        mergeSkills([step1SkillInput.trim()]);
                        setStep1SkillInput('');
                      }
                    }}
                    className="px-4 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Add Skill
                  </button>
                </div>

                {skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((s) => (
                      <span
                        key={s}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-xs"
                      >
                        {s}
                        <button
                          type="button"
                          onClick={() => setSkills((prev) => prev.filter((item) => item !== s))}
                          className="text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer"
                          aria-label={`Remove ${s}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Work Experience */}
              <div className="border-t border-[var(--hg-border)] pt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif-display text-lg font-semibold flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-[var(--hg-accent)] shrink-0" />
                      Work Experience ({experience.length})
                    </h3>
                    <p className="text-xs text-[var(--hg-muted-fg)]">
                      Structured roles extracted from your resume or entered directly.
                    </p>
                  </div>
                  {autofillSources.experience && (
                    <span className="text-[11px] font-mono-tabular text-[var(--hg-accent)]">
                      Autofilled ({autofillSources.experience})
                    </span>
                  )}
                </div>

                {experience.length > 0 && (
                  <div className="divide-y divide-[var(--hg-border)] border border-[var(--hg-border)] rounded-[8px] bg-[var(--hg-bg)]">
                    {experience.map((exp) => (
                      <div key={exp.id} className="p-3.5 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex flex-wrap items-baseline gap-2 text-xs">
                            <span className="font-semibold text-[var(--hg-fg)]">
                              {exp.role} · {exp.company}
                            </span>
                            {exp.period && (
                              <span className="font-mono-tabular text-[var(--hg-muted-fg)]">
                                {exp.period}
                              </span>
                            )}
                            {exp.source && (
                              <span className="font-mono-tabular text-[11px] text-[var(--hg-accent)]">
                                Source: {exp.source}
                              </span>
                            )}
                          </div>
                          {exp.summary && (
                            <p className="text-xs text-[var(--hg-muted-fg)] leading-relaxed">
                              {exp.summary}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${exp.role} at ${exp.company}`}
                          onClick={() =>
                            setExperience((prev) => prev.filter((item) => item.id !== exp.id))
                          }
                          className="p-1.5 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={expRole}
                    onChange={(e) => setExpRole(e.target.value)}
                    placeholder="Role / Title (e.g. Staff Engineer)"
                    className="px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <input
                    type="text"
                    value={expCompany}
                    onChange={(e) => setExpCompany(e.target.value)}
                    placeholder="Company name"
                    className="px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <input
                    type="text"
                    value={expPeriod}
                    onChange={(e) => setExpPeriod(e.target.value)}
                    placeholder="Period (e.g. 2021 – Present)"
                    className="px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={expSummary}
                    onChange={(e) => setExpSummary(e.target.value)}
                    placeholder="Key impact, systems built, or metrics..."
                    className="flex-1 px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <button
                    type="button"
                    disabled={!expRole.trim() || !expCompany.trim()}
                    onClick={handleAddManualExperience}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Experience
                  </button>
                </div>
              </div>

              {/* Education */}
              <div className="border-t border-[var(--hg-border)] pt-5 space-y-3">
                <h3 className="font-serif-display text-lg font-semibold flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-[var(--hg-accent)] shrink-0" />
                  Education ({education.length})
                </h3>

                {education.length > 0 && (
                  <div className="divide-y divide-[var(--hg-border)] border border-[var(--hg-border)] rounded-[8px] bg-[var(--hg-bg)]">
                    {education.map((edu) => (
                      <div key={edu.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <span>
                          <strong className="text-[var(--hg-fg)]">{edu.degree}</strong>
                          {edu.institution ? ` · ${edu.institution}` : ''}
                          {edu.year ? (
                            <span className="font-mono-tabular text-[var(--hg-muted-fg)]">
                              {' '}
                              ({edu.year})
                            </span>
                          ) : null}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${edu.degree}`}
                          onClick={() =>
                            setEducation((prev) => prev.filter((item) => item.id !== edu.id))
                          }
                          className="p-1.5 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={eduDegree}
                    onChange={(e) => setEduDegree(e.target.value)}
                    placeholder="Degree (e.g. B.Tech Computer Science)"
                    className="flex-1 px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <input
                    type="text"
                    value={eduInstitution}
                    onChange={(e) => setEduInstitution(e.target.value)}
                    placeholder="Institution"
                    className="flex-1 px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <input
                    type="text"
                    value={eduYear}
                    onChange={(e) => setEduYear(e.target.value)}
                    placeholder="Year"
                    className="w-full sm:w-28 px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
                  />
                  <button
                    type="button"
                    disabled={!eduDegree.trim()}
                    onClick={handleAddManualEducation}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Education
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="step-2"
            custom={direction}
            variants={wizardStepVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="space-y-6"
          >
            {/* GitHub & LinkedIn dual cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* GitHub Card */}
              <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4">
                <div className="flex items-center gap-2.5">
                  <Github className="w-5 h-5 text-[var(--hg-fg)]" />
                  <div>
                    <h3 className="font-serif-display text-lg font-semibold">GitHub Repositories</h3>
                    <p className="text-xs text-[var(--hg-muted-fg)]">
                      Import public repos and top languages via GitHub API.
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={githubUser}
                    onChange={(e) => setGithubUser(e.target.value)}
                    placeholder="GitHub username (e.g. gaearon)"
                    className="flex-1 px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <button
                    type="button"
                    onClick={handleGithubFetch}
                    disabled={ghLoading || !githubUser.trim()}
                    className="px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {ghLoading ? 'Fetching...' : 'Fetch Repos'}
                  </button>
                </div>

                {ghRepos.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                      {ghRepos.map((repo) => {
                        const checked = selectedGhIds.includes(repo.id);
                        return (
                          <label
                            key={repo.id}
                            className="flex items-start gap-2.5 p-2.5 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked)
                                  setSelectedGhIds((p) => [...p, repo.id]);
                                else setSelectedGhIds((p) => p.filter((id) => id !== repo.id));
                              }}
                              className="mt-0.5"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold truncate">{repo.title}</p>
                              <p className="text-[11px] text-[var(--hg-muted-fg)] line-clamp-1">
                                {repo.description}
                              </p>
                              <p className="text-[11px] font-mono-tabular text-[var(--hg-accent)] mt-0.5">
                                {repo.techStack.join(' · ')}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={handleImportSelectedGithub}
                      className="w-full py-2 text-xs font-semibold rounded-[3px] border border-[var(--hg-accent)] text-[var(--hg-accent)] hover:bg-[var(--hg-accent-soft)] cursor-pointer"
                    >
                      Import Selected Repos & Languages
                    </button>
                  </div>
                )}
              </div>

              {/* LinkedIn Card */}
              <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4">
                <div className="flex items-center gap-2.5">
                  <Linkedin className="w-5 h-5 text-[var(--hg-fg)]" />
                  <div>
                    <h3 className="font-serif-display text-lg font-semibold">LinkedIn Profile Data</h3>
                    <p className="text-xs text-[var(--hg-muted-fg)]">
                      LinkedIn does not expose private profiles to third-party APIs. Paste exported profile text below to parse.
                    </p>
                  </div>
                </div>

                <input
                  type="url"
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder="https://linkedin.com/in/your-handle"
                  className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />

                <textarea
                  rows={4}
                  value={linkedinText}
                  onChange={(e) => setLinkedinText(e.target.value)}
                  placeholder="Paste text from your LinkedIn profile PDF or About/Experience sections..."
                  className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />

                <button
                  type="button"
                  disabled={parsingLinkedin || !linkedinText.trim()}
                  onClick={handleLinkedinImport}
                  className="w-full py-2 text-xs font-semibold rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] disabled:opacity-50 cursor-pointer"
                >
                  {parsingLinkedin ? 'Parsing LinkedIn Export...' : 'Parse LinkedIn Export'}
                </button>
              </div>
            </div>

            {/* Skills & Manual Project Entry + Merged Preview */}
            <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5">
              <div>
                <h3 className="font-serif-display text-lg font-semibold">Skills & Merged Projects</h3>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Deduplicated skills and project cards grouped with source tags.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (skillInput.trim()) {
                        mergeSkills([skillInput.trim()]);
                        setSkillInput('');
                      }
                    }
                  }}
                  placeholder="Add a skill (press Enter)..."
                  className="flex-1 px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (skillInput.trim()) {
                      mergeSkills([skillInput.trim()]);
                      setSkillInput('');
                    }
                  }}
                  className="px-4 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
                >
                  Add Skill
                </button>
              </div>

              {skills.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {skills.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-xs"
                    >
                      {s}
                      <button
                        type="button"
                        onClick={() => setSkills((prev) => prev.filter((item) => item !== s))}
                        className="text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer"
                        aria-label={`Remove ${s}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Add Manual Project */}
              <div className="border-t border-[var(--hg-border)] pt-4 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Add Manual Project
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={projTitle}
                    onChange={(e) => setProjTitle(e.target.value)}
                    placeholder="Project title"
                    className="px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <input
                    type="text"
                    value={projStack}
                    onChange={(e) => setProjStack(e.target.value)}
                    placeholder="Tech stack (comma-separated)"
                    className="px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <input
                    type="url"
                    value={projUrl}
                    onChange={(e) => setProjUrl(e.target.value)}
                    placeholder="Live or repo URL"
                    className="px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
                <div className="flex gap-3">
                  <input
                    type="text"
                    value={projDesc}
                    onChange={(e) => setProjDesc(e.target.value)}
                    placeholder="Short architectural summary..."
                    className="flex-1 px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualProject}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Project
                  </button>
                </div>
              </div>

              {/* Project List */}
              {projects.length > 0 && (
                <div className="divide-y divide-[var(--hg-border)] border-t border-[var(--hg-border)]">
                  {projects.map((p, idx) => (
                    <div key={p.id} className="py-3 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <span>{p.title}</span>
                          <span className="text-[11px] font-mono-tabular text-[var(--hg-accent)]">
                            Source: {p.source}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">{p.description}</p>
                        {p.techStack.length > 0 && (
                          <p className="text-xs font-mono-tabular text-[var(--hg-muted-fg)] mt-1">
                            {p.techStack.join(' · ')}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveProject(idx, -1)}
                          aria-label="Move project up"
                          className="p-1.5 rounded-[3px] border border-[var(--hg-border)] hover:bg-[var(--hg-muted)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveProject(idx, 1)}
                          aria-label="Move project down"
                          className="p-1.5 rounded-[3px] border border-[var(--hg-border)] hover:bg-[var(--hg-muted)] cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setProjects((prev) => prev.filter((x) => x.id !== p.id))}
                          aria-label="Delete project"
                          className="p-1.5 rounded-[3px] border border-[var(--hg-border)] text-[var(--hg-danger)] hover:bg-[var(--hg-danger-soft)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div
            key="step-3"
            custom={direction}
            variants={wizardStepVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="space-y-6"
          >
            {/* Photo & CTC */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Profile Photo */}
              <div className="lg:col-span-4 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 flex flex-col items-center justify-center text-center space-y-4">
                <div className="w-28 h-28 rounded-full border-2 border-[var(--hg-accent)] bg-[var(--hg-muted)] overflow-hidden flex items-center justify-center">
                  {photoDataUrl ? (
                    <img
                      src={photoDataUrl}
                      alt="Profile preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="font-serif-display text-2xl font-semibold text-[var(--hg-muted-fg)]">
                      {(fullName || 'HG').slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold">Profile Portrait</p>
                  <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                    Circular crop preview (PNG/JPG up to 3 MB)
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePhotoSelect(f);
                    }}
                  />
                </label>
              </div>

              {/* Interactive Current & Expected CTC Controls */}
              <div className="lg:col-span-8 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hg-border)] pb-3">
                  <div>
                    <h3 className="font-serif-display text-lg font-semibold">
                      Compensation Expectations
                    </h3>
                    <p className="text-xs text-[var(--hg-muted-fg)]">
                      0.5 LPA increments with instant hike calculation.
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-[var(--hg-muted-fg)] block">Expected Hike</span>
                    <RollingNumber
                      value={hikePercent}
                      prefix={hikePercent >= 0 ? '+' : ''}
                      suffix="%"
                      className="text-lg font-semibold text-[var(--hg-accent)]"
                    />
                  </div>
                </div>

                {/* Current CTC */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold">Current Annual CTC</label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrentCtc((v) => Math.max(0, Number((v - 0.5).toFixed(1))))}
                        className="w-7 h-7 rounded-[3px] border border-[var(--hg-border)] text-sm font-mono-tabular cursor-pointer"
                      >
                        -
                      </button>
                      <RollingNumber
                        value={currentCtc}
                        decimals={1}
                        prefix="₹"
                        suffix=" LPA"
                        className="text-base font-semibold min-w-[92px] text-center"
                      />
                      <button
                        type="button"
                        onClick={() => setCurrentCtc((v) => Math.min(200, Number((v + 0.5).toFixed(1))))}
                        className="w-7 h-7 rounded-[3px] border border-[var(--hg-border)] text-sm font-mono-tabular cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    step={0.5}
                    value={currentCtc}
                    onChange={(e) => setCurrentCtc(Number(e.target.value))}
                    className="w-full hg-range"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[6, 12, 18, 25, 35, 50].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCurrentCtc(preset)}
                        className={`px-2.5 py-1 text-xs font-mono-tabular rounded-[3px] border cursor-pointer ${
                          currentCtc === preset
                            ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] border-[var(--hg-primary)]'
                            : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                        }`}
                      >
                        {preset} LPA
                      </button>
                    ))}
                  </div>
                </div>

                {/* Expected CTC */}
                <div className="space-y-2 pt-2 border-t border-[var(--hg-border)]">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold">Expected Annual CTC</label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpectedCtc((v) => Math.max(0, Number((v - 0.5).toFixed(1))))}
                        className="w-7 h-7 rounded-[3px] border border-[var(--hg-border)] text-sm font-mono-tabular cursor-pointer"
                      >
                        -
                      </button>
                      <RollingNumber
                        value={expectedCtc}
                        decimals={1}
                        prefix="₹"
                        suffix=" LPA"
                        className="text-base font-semibold min-w-[92px] text-center"
                      />
                      <button
                        type="button"
                        onClick={() => setExpectedCtc((v) => Math.min(200, Number((v + 0.5).toFixed(1))))}
                        className="w-7 h-7 rounded-[3px] border border-[var(--hg-border)] text-sm font-mono-tabular cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    step={0.5}
                    value={expectedCtc}
                    onChange={(e) => setExpectedCtc(Number(e.target.value))}
                    className="w-full hg-range"
                  />
                </div>
              </div>
            </div>

            {/* Notice Period & Work Preferences */}
            <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif-display text-lg font-semibold">
                      Notice Period, Last Working Day &amp; MNC Layoff Status
                    </h3>
                    <p className="text-xs text-[var(--hg-muted-fg)]">
                      Update weekly so recruiters hiring laid-off MNC talent see your immediate
                      joining readiness. Automatic reminders are emailed if unconfirmed for 7 days.
                    </p>
                  </div>
                  <span className="font-mono-tabular text-sm font-semibold text-[var(--hg-accent)]">
                    {noticePeriodDays === 0 ? 'Immediate Joiner' : `${noticePeriodDays} Days`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)]">
                  <div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isLaidOff}
                        onChange={(e) => setIsLaidOff(e.target.checked)}
                      />
                      Impacted by an MNC layoff / restructuring
                    </label>
                    <p className="text-[11px] text-[var(--hg-muted-fg)] mt-1">
                      Prioritizes your profile for recruiters actively seeking laid-off MNC professionals.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Previous MNC / Employer
                    </label>
                    <input
                      type="text"
                      value={previousMnc}
                      onChange={(e) => setPreviousMnc(e.target.value)}
                      placeholder="e.g. Microsoft, Amazon, Google, Stripe"
                      className="w-full px-3 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {NOTICE_OPTIONS.map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => setNoticePeriodDays(opt.days)}
                      className={`py-2 px-2 text-xs font-semibold rounded-[3px] border cursor-pointer transition-colors ${
                        noticePeriodDays === opt.days
                          ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] border-[var(--hg-primary)]'
                          : 'border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-accent)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={servingNotice}
                      onChange={(e) => setServingNotice(e.target.checked)}
                    />
                    Currently Serving Notice Period
                  </label>

                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-[var(--hg-fg)]">
                      Last Working Day (LWD):
                    </label>
                    <input
                      type="date"
                      value={lastWorkingDay}
                      onChange={(e) => setLastWorkingDay(e.target.value)}
                      className="px-2.5 py-1 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-[var(--hg-border)] pt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs font-semibold mb-2">Preferred Work Modes</label>
                  <div className="flex flex-wrap gap-2">
                    {WORK_MODES.map((m) => {
                      const active = preferredModes.includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            setPreferredModes((prev) =>
                              active ? prev.filter((x) => x !== m) : [...prev, m]
                            )
                          }
                          className={`px-3.5 py-1.5 text-xs font-semibold rounded-[3px] border cursor-pointer ${
                            active
                              ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] border-[var(--hg-primary)]'
                              : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                          }`}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-2">Preferred Target Cities</label>
                  <div className="flex flex-wrap gap-2">
                    {CITY_SUGGESTIONS.map((c) => {
                      const active = preferredCities.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() =>
                            setPreferredCities((prev) =>
                              active ? prev.filter((x) => x !== c) : [...prev, c]
                            )
                          }
                          className={`px-3 py-1.5 text-xs font-semibold rounded-[3px] border cursor-pointer ${
                            active
                              ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] border-[var(--hg-primary)]'
                              : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium mt-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={relocate}
                      onChange={(e) => setRelocate(e.target.checked)}
                    />
                    Open to relocating for the right engineering/product team
                  </label>
                </div>
              </div>
            </div>

            {mobileError && (
              <div className="p-3.5 rounded-[8px] border border-[var(--hg-danger)] bg-[var(--hg-danger-soft)] text-xs text-[var(--hg-danger)]">
                {mobileError}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Footer Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--hg-border)] pt-5">
        <div className="flex items-center gap-3">
          {step > 1 && (
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold hover:border-[var(--hg-accent)] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          )}
          <button
            type="button"
            onClick={handleSkip}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-medium text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            Skip for now
          </button>
        </div>

        <div>
          {step < 3 ? (
            <button
              type="button"
              onClick={handleNext}
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold hover:bg-[var(--hg-primary-hover)] disabled:opacity-50 cursor-pointer"
            >
              <span>{saving ? 'Saving...' : 'Save & Continue'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinalize}
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold hover:bg-[var(--hg-primary-hover)] disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Finalizing...' : 'Complete & Save Profile'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
