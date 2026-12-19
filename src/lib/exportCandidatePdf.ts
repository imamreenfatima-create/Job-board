import { jsPDF } from 'jspdf';
import type { Application, CandidateProfile } from '../types';

export interface ExportCandidatePdfContext {
  application?: Application;
  targetJobTitle?: string;
}

/**
 * Built-in jsPDF standard fonts (Helvetica) use WinAnsi encoding, where symbols
 * like ₹ (U+20B9), → (U+2192), em-dashes, or smart quotes can render incorrectly.
 * Normalize text cleanly before drawing so every PDF is crisp and legible.
 */
function sanitizePdfText(value: string | undefined | null): string {
  if (!value) return '';
  return value
    .replace(/₹\s*/g, 'INR ')
    .replace(/→/g, '->')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyFilename(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'candidate';
}

function formatDateReadable(iso?: string): string {
  if (!iso) {
    return new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return sanitizePdfText(iso);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function exportCandidateProfilePdf(
  profile: CandidateProfile,
  context?: ExportCandidatePdfContext
): string {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 18;

  const COLORS = {
    ink: [20, 20, 22] as const,
    muted: [82, 82, 91] as const,
    accent: [63, 63, 70] as const,
    border: [228, 228, 231] as const,
    warmBg: [247, 247, 248] as const,
    warmBorder: [228, 228, 231] as const,
    softBg: [239, 239, 242] as const,
  };

  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 18;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.accent);
      doc.text('HIREGINIE JOB BOARD · CANDIDATE PROFILE DOSSIER', marginX, 11);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...COLORS.muted);
      doc.text(sanitizePdfText(profile.fullName), pageWidth - marginX, 11, {
        align: 'right',
      });
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.25);
      doc.line(marginX, 13.5, pageWidth - marginX, 13.5);
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(12);
    y += 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.accent);
    doc.text(sanitizePdfText(title).toUpperCase(), marginX, y);
    y += 2;
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.3);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 4.5;
  };

  const drawWrappedText = (
    text: string,
    opts?: {
      fontSize?: number;
      bold?: boolean;
      color?: readonly [number, number, number];
      indent?: number;
      lineHeight?: number;
      spacingAfter?: number;
    }
  ) => {
    const clean = sanitizePdfText(text);
    if (!clean) return;
    const fontSize = opts?.fontSize ?? 9.5;
    const lineHeight = opts?.lineHeight ?? fontSize * 0.45;
    const indent = opts?.indent ?? 0;
    const width = contentWidth - indent;

    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(...(opts?.color ?? COLORS.ink));

    const lines = doc.splitTextToSize(clean, width) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 1);
      doc.text(line, marginX + indent, y);
      y += lineHeight;
    }
    if (opts?.spacingAfter) {
      y += opts.spacingAfter;
    }
  };

  // 1. Header Banner
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.accent);
  doc.text('HIREGINIE JOB BOARD · CANDIDATE PROFILE DOSSIER', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.muted);
  const metaRight = `Exported ${formatDateReadable()} · Profile ${profile.completeness ?? 0}% complete`;
  doc.text(sanitizePdfText(metaRight), pageWidth - marginX, y, { align: 'right' });

  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(...COLORS.ink);
  doc.text(sanitizePdfText(profile.fullName || 'Candidate'), marginX, y);

  y += 6;
  if (profile.headline) {
    drawWrappedText(profile.headline, {
      fontSize: 10.5,
      color: COLORS.muted,
      lineHeight: 4.8,
      spacingAfter: 1.5,
    });
  }

  const contactParts = [
    profile.email,
    profile.mobile || 'Mobile not shared',
    profile.city || 'Location flexible',
    `Visibility: ${(profile.visibility || 'public').replace(/_/g, ' ')}`,
  ].filter(Boolean);

  drawWrappedText(contactParts.join('  ·  '), {
    fontSize: 8.5,
    color: COLORS.muted,
    lineHeight: 4,
    spacingAfter: 2,
  });

  doc.setDrawColor(...COLORS.accent);
  doc.setLineWidth(0.7);
  doc.line(marginX, y, marginX + 26, y);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.line(marginX + 26, y, pageWidth - marginX, y);
  y += 5;

  // 2. Shortlist / Pipeline Context (when exported from Recruiter Pipeline or Talent Directory)
  const app = context?.application;
  if (app) {
    const boxLines: { label: string; value: string }[] = [
      {
        label: 'Mandate & Stage',
        value: `${app.job?.title || 'Open Role'}${app.job?.companyName ? ` at ${app.job.companyName}` : ''}  ·  Stage: ${app.stage.toUpperCase()}${typeof app.appliedMatchScore === 'number' ? `  ·  ${app.appliedMatchScore}% Role Match` : ''}`,
      },
    ];

    if (app.recommendedFromJobTitle) {
      boxLines.push({
        label: 'Cross-Role Shortlist',
        value: `Shortlisted from ${app.recommendedFromJobTitle}`,
      });
    } else if (app.crossRoleRecommendation) {
      boxLines.push({
        label: 'AI Cross-Role Fit',
        value: `${app.crossRoleRecommendation.recommendedMatchScore}% match for ${app.crossRoleRecommendation.jobTitle} (${app.crossRoleRecommendation.appliedMatchScore}% on applied role) - ${app.crossRoleRecommendation.reason}`,
      });
    }

    const activeInterview = (app.interviews || []).find((iv) => iv.status !== 'cancelled');
    if (activeInterview) {
      const slotInfo = activeInterview.confirmedSlot
        ? `Confirmed: ${formatDateReadable(activeInterview.confirmedSlot.startIso)} (${activeInterview.confirmedSlot.label || `${activeInterview.durationMinutes} min`})`
        : `${activeInterview.candidateAvailableSlotIds.length}/${activeInterview.proposedSlots.length} candidate slots marked available`;
      boxLines.push({
        label: 'Interview Status',
        value: `${activeInterview.roundTitle} (${activeInterview.format.toUpperCase()}) · ${activeInterview.status.replace(/_/g, ' ').toUpperCase()} · ${slotInfo}`,
      });
    }

    if (app.recruiterNotes?.trim()) {
      boxLines.push({
        label: 'Recruiter Notes',
        value: app.recruiterNotes.trim(),
      });
    }

    if (app.coverNote?.trim()) {
      boxLines.push({
        label: 'Candidate Cover Note',
        value: app.coverNote.trim(),
      });
    }

    // Measure height dynamically before drawing shaded container
    doc.setFontSize(8.8);
    let boxHeight = 10;
    const preparedRows = boxLines.map((row) => {
      const wrapped = doc.splitTextToSize(
        sanitizePdfText(`${row.label}: ${row.value}`),
        contentWidth - 8
      ) as string[];
      boxHeight += wrapped.length * 4.2 + 1.2;
      return wrapped;
    });

    ensureSpace(boxHeight + 4);
    doc.setFillColor(...COLORS.warmBg);
    doc.setDrawColor(...COLORS.warmBorder);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, y, contentWidth, boxHeight, 1.5, 1.5, 'FD');

    let boxY = y + 5.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.accent);
    doc.text('PIPELINE & STAKEHOLDER REVIEW SUMMARY', marginX + 4, boxY);
    boxY += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(...COLORS.ink);
    for (const wrapped of preparedRows) {
      for (const line of wrapped) {
        doc.text(line, marginX + 4, boxY);
        boxY += 4.2;
      }
      boxY += 1.2;
    }
    y += boxHeight + 4;
  } else if (context?.targetJobTitle || typeof profile.jdMatchScore === 'number') {
    const summaryText = [
      context?.targetJobTitle ? `Evaluated for: ${context.targetJobTitle}` : '',
      typeof profile.jdMatchScore === 'number' ? `JD Match Score: ${profile.jdMatchScore}%` : '',
    ]
      .filter(Boolean)
      .join('  ·  ');

    if (summaryText) {
      ensureSpace(12);
      doc.setFillColor(...COLORS.warmBg);
      doc.setDrawColor(...COLORS.warmBorder);
      doc.roundedRect(marginX, y, contentWidth, 9.5, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(...COLORS.accent);
      doc.text(sanitizePdfText(summaryText), marginX + 4, y + 6);
      y += 13;
    }
  }

  // 3. Key Snapshot Grid (4 columns)
  ensureSpace(20);
  const colW = contentWidth / 4;
  const snapshotH = 15.5;
  doc.setFillColor(...COLORS.softBg);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentWidth, snapshotH, 1.5, 1.5, 'FD');

  const noticeText = [
    profile.noticePeriodDays === 0
      ? 'Immediate Joiner'
      : `${profile.noticePeriodDays}d${profile.servingNotice ? ' (Serving)' : ''}`,
    profile.lastWorkingDay ? `LWD ${profile.lastWorkingDay}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const modesText =
    profile.preferredModes?.length > 0 ? profile.preferredModes.join(', ') : 'Flexible';
  const citiesText =
    profile.preferredCities?.length > 0 ? profile.preferredCities.slice(0, 2).join(', ') : profile.city || 'Any';
  const mncLabel = profile.isLaidOff
    ? profile.previousMnc
      ? `Ex-${profile.previousMnc} (Laid-Off)`
      : 'Laid-Off MNC'
    : profile.previousMnc || `${profile.totalExperience ?? 0} yrs`;

  const snapshotCells = [
    { label: 'EXPERIENCE / MNC', value: `${profile.totalExperience ?? 0} yrs · ${mncLabel}` },
    {
      label: 'COMPENSATION',
      value: `INR ${profile.currentCtc ?? 0} -> ${profile.expectedCtc ?? 0} LPA`,
    },
    { label: 'NOTICE & LWD', value: noticeText },
    { label: 'PREFERENCES', value: `${modesText} · ${citiesText}` },
  ];

  snapshotCells.forEach((cell, idx) => {
    const cx = marginX + idx * colW;
    if (idx > 0) {
      doc.setDrawColor(...COLORS.border);
      doc.line(cx, y + 2.5, cx, y + snapshotH - 2.5);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    doc.text(cell.label, cx + 3, y + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...COLORS.ink);
    const valLines = doc.splitTextToSize(sanitizePdfText(cell.value), colW - 6) as string[];
    doc.text(valLines.slice(0, 2), cx + 3, y + 10);
  });

  y += snapshotH + 5;

  // 4. Executive Summary
  if (profile.summary?.trim()) {
    drawSectionHeading('Executive Summary');
    drawWrappedText(profile.summary, {
      fontSize: 9.5,
      color: COLORS.ink,
      lineHeight: 4.5,
      spacingAfter: 2,
    });
  }

  // 5. Core Skills
  if (profile.skills?.length) {
    drawSectionHeading('Core Skills & Competencies');
    drawWrappedText(profile.skills.join('  ·  '), {
      fontSize: 9.2,
      bold: false,
      color: COLORS.ink,
      lineHeight: 4.5,
      spacingAfter: 2,
    });
  }

  // 6. Work Experience
  if (profile.experience?.length) {
    drawSectionHeading('Work Experience');
    for (const exp of profile.experience) {
      ensureSpace(16);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...COLORS.ink);
      doc.text(
        sanitizePdfText(`${exp.role}${exp.company ? ` — ${exp.company}` : ''}`),
        marginX,
        y
      );
      if (exp.period) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...COLORS.muted);
        doc.text(sanitizePdfText(exp.period), pageWidth - marginX, y, { align: 'right' });
      }
      y += 4.5;
      if (exp.summary) {
        drawWrappedText(exp.summary, {
          fontSize: 9,
          color: COLORS.muted,
          lineHeight: 4.2,
          spacingAfter: 2.5,
        });
      } else {
        y += 1.5;
      }
    }
  }

  // 7. Projects
  if (profile.projects?.length) {
    drawSectionHeading('Key Projects');
    for (const proj of profile.projects) {
      ensureSpace(14);
      const titleLine = `${proj.title}${proj.source ? ` (${proj.source})` : ''}`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.8);
      doc.setTextColor(...COLORS.ink);
      doc.text(sanitizePdfText(titleLine), marginX, y);
      if (proj.period) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...COLORS.muted);
        doc.text(sanitizePdfText(proj.period), pageWidth - marginX, y, { align: 'right' });
      }
      y += 4.2;

      if (proj.techStack?.length) {
        drawWrappedText(`Stack: ${proj.techStack.join(', ')}`, {
          fontSize: 8.3,
          color: COLORS.accent,
          lineHeight: 3.8,
          spacingAfter: 0.8,
        });
      }
      if (proj.description) {
        drawWrappedText(proj.description, {
          fontSize: 9,
          color: COLORS.muted,
          lineHeight: 4.2,
          spacingAfter: 1,
        });
      }
      if (proj.url) {
        drawWrappedText(`URL: ${proj.url}`, {
          fontSize: 8.2,
          color: COLORS.muted,
          lineHeight: 3.8,
          spacingAfter: 2,
        });
      } else {
        y += 1.5;
      }
    }
  }

  // 8. Education
  if (profile.education?.length) {
    drawSectionHeading('Education');
    for (const edu of profile.education) {
      ensureSpace(10);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...COLORS.ink);
      doc.text(
        sanitizePdfText(`${edu.degree}${edu.institution ? ` · ${edu.institution}` : ''}`),
        marginX,
        y
      );
      if (edu.year) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...COLORS.muted);
        doc.text(sanitizePdfText(edu.year), pageWidth - marginX, y, { align: 'right' });
      }
      y += 5;
    }
  }

  // 9. Screening Responses (if exported from an application)
  if (app?.answers?.length) {
    drawSectionHeading('Screening Responses');
    for (const ans of app.answers) {
      ensureSpace(12);
      const qTitle = `${ans.prompt}${ans.mustHave ? ' [Must-Have]' : ''}${ans.flaggedMismatch ? ' [FLAGGED MISMATCH]' : ''}`;
      drawWrappedText(qTitle, {
        fontSize: 9,
        bold: true,
        color: ans.flaggedMismatch ? COLORS.accent : COLORS.ink,
        lineHeight: 4.1,
        spacingAfter: 0.5,
      });
      drawWrappedText(`Answer: ${ans.answer || 'Not provided'}`, {
        fontSize: 8.8,
        color: COLORS.muted,
        indent: 3,
        lineHeight: 4,
        spacingAfter: 2,
      });
    }
  }

  // 10. Profiles & Links
  const linkItems: string[] = [];
  if (profile.githubUsername) {
    linkItems.push(`GitHub: https://github.com/${profile.githubUsername}`);
  }
  if (profile.linkedinUrl) {
    linkItems.push(`LinkedIn: ${profile.linkedinUrl}`);
  }
  for (const link of profile.links || []) {
    if (link.url) {
      linkItems.push(`${link.label || 'Link'}: ${link.url}`);
    }
  }
  if (linkItems.length > 0) {
    drawSectionHeading('Profiles & Links');
    for (const item of linkItems) {
      drawWrappedText(item, {
        fontSize: 8.8,
        color: COLORS.muted,
        lineHeight: 4,
        spacingAfter: 1,
      });
    }
  }

  // Page Footers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    doc.setPage(pageNum);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      'Generated via Hireginie Job Board · Confidential Candidate Dossier for Review & Stakeholder Sharing',
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    });
  }

  const slug = slugifyFilename(profile.fullName || 'candidate');
  const suffix = app ? `${app.stage}-dossier` : 'candidate-profile';
  const filename = `${slug}-${suffix}.pdf`;
  doc.save(filename);
  return filename;
}
