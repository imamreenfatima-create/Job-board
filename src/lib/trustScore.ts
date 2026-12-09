import type { CandidateProfile } from '../types';

export interface TrustScoreSignal {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  verified: boolean;
  detail: string;
}

export interface TrustScoreBreakdown {
  score: number;
  tier: 'Verified MNC Talent' | 'Confirmed' | 'Standard' | 'Incomplete';
  signals: TrustScoreSignal[];
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function computeCandidateTrustScore(
  profile: Partial<CandidateProfile> | null | undefined,
  nowMs = Date.now()
): TrustScoreBreakdown {
  if (!profile) {
    return { score: 0, tier: 'Incomplete', signals: [] };
  }

  const hasContact = Boolean(profile.email?.trim() && profile.mobile?.trim());
  const hasCareerProof = Boolean(
    (profile.experience && profile.experience.length > 0) ||
      profile.linkedinUrl?.trim() ||
      profile.githubUsername?.trim()
  );

  const confirmedMs = profile.availabilityConfirmedAt
    ? Date.parse(profile.availabilityConfirmedAt)
    : 0;
  const ageMs = confirmedMs > 0 ? Math.max(0, nowMs - confirmedMs) : Infinity;
  const isWeeklyFresh = ageMs < SEVEN_DAYS_MS;
  const hasAnyConfirmation = confirmedMs > 0;
  const availabilityPts = isWeeklyFresh ? 25 : hasAnyConfirmation ? 10 : 0;

  const hasMncContext = Boolean(profile.isLaidOff && profile.previousMnc?.trim());
  const mncPts = hasMncContext ? 15 : profile.isLaidOff || profile.previousMnc?.trim() ? 8 : 0;

  const docStatus = profile.severanceDocStatus || 'unverified';
  const hasUploadedDoc = Boolean(profile.severanceDocDataUrl?.trim()) ||
    docStatus === 'document_uploaded' ||
    docStatus === 'verified';
  const hasSelfConfirmed = docStatus === 'self_confirmed';
  const severancePts = hasUploadedDoc ? 40 : hasSelfConfirmed ? 20 : 0;

  const signals: TrustScoreSignal[] = [
    {
      id: 'contact',
      label: 'Verified Contact Details',
      points: hasContact ? 10 : 0,
      maxPoints: 10,
      verified: hasContact,
      detail: hasContact ? 'Email & phone on file' : 'Add mobile number to verify',
    },
    {
      id: 'career',
      label: 'Career & Public Profile Links',
      points: hasCareerProof ? 10 : 0,
      maxPoints: 10,
      verified: hasCareerProof,
      detail: hasCareerProof ? 'Work history / LinkedIn / GitHub linked' : 'Add experience or profile link',
    },
    {
      id: 'availability',
      label: '7-Day LWD & Notice Confirmation',
      points: availabilityPts,
      maxPoints: 25,
      verified: isWeeklyFresh,
      detail: isWeeklyFresh
        ? 'Verified within last 7 days'
        : hasAnyConfirmation
        ? 'Refresh overdue (> 7 days)'
        : 'Confirm Last Working Day',
    },
    {
      id: 'mnc',
      label: 'MNC Layoff Employer Context',
      points: mncPts,
      maxPoints: 15,
      verified: hasMncContext,
      detail: hasMncContext
        ? `Ex-${profile.previousMnc}`
        : 'Specify previous MNC employer',
    },
    {
      id: 'severance',
      label: 'Severance Documentation',
      points: severancePts,
      maxPoints: 40,
      verified: hasUploadedDoc || hasSelfConfirmed,
      detail: hasUploadedDoc
        ? profile.severanceDocName
          ? `Document attached (${profile.severanceDocName})`
          : 'Severance document uploaded'
        : hasSelfConfirmed
        ? 'Self-confirmed (+20 pts; upload doc for full +40)'
        : 'Upload or confirm severance notice (+40 pts)',
    },
  ];

  const score = Math.min(
    100,
    signals.reduce((acc, s) => acc + s.points, 0)
  );

  const tier: TrustScoreBreakdown['tier'] =
    score >= 85
      ? 'Verified MNC Talent'
      : score >= 60
      ? 'Confirmed'
      : score >= 35
      ? 'Standard'
      : 'Incomplete';

  return { score, tier, signals };
}
