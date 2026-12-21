export const ABOUT_HIREGINIE_TEXT =
  'Hireginie is a prominent talent search company specializing in connecting top talent with leading organizations. We are committed to excellence and offer customized recruitment solutions across industries, ensuring a seamless and transparent hiring process. Our mission is to empower both clients and candidates by matching the right talent with the right opportunities, fostering growth and success for all.';

export const HIREGINIE_FOOTER_LINE =
  'Linkedin: www.linkedin.com/company/hireginie-pvt-ltd/ | Website: www.Hireginie.com';

export interface HireginieJdInput {
  title: string;
  aboutClient: string;
  locations: string[];
  minExp: number;
  maxExp: number;
  education?: string;
  aboutRole: string;
  responsibilities: string[];
  requirements: string[];
}

export interface LegacyJobForJdNormalization {
  title: string;
  designation?: string;
  companyName?: string;
  hideCompany?: boolean;
  hideDesignation?: boolean;
  hideBudget?: boolean;
  industry?: string;
  workMode?: string;
  locations?: string[];
  minExp?: number;
  maxExp?: number;
  education?: string;
  skills?: string[];
  description?: string;
}

/**
 * Strips Markdown hashtags (#, ##, ###), bold/italic asterisks (** / __ / *),
 * inline backticks, and normalizes bullet prefixes ("- " / "* ") to clean "• " bullets.
 * Preserves URLs and query strings such as /?job=job_1.
 */
export function stripMarkdownHashtags(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/\r\n/g, '\n');

  // Remove bold/italic markers while preserving content
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '$1');
  text = text.replace(/__([^_\n]+)__/g, '$1');
  // Remove standalone markdown italic markers like _Note: ..._ at line start/end
  text = text.replace(/(^|\s)_([^_\n]{2,})_(\s|$|[.,;:])/g, '$1$2$3');
  // Remove single-asterisk emphasis without touching multiplication or lone bullets
  text = text.replace(/(^|[\s(])\*([^\s*\n][^*\n]*?[^\s*\n])\*([\s).,;:]|$)/g, '$1$2$3');
  // Remove inline code backticks
  text = text.replace(/`([^`\n]+)`/g, '$1');

  const lines = text.split('\n').map((line) => {
    let cleaned = line;
    // Strip ATX markdown heading hashes at start of line (e.g. "### Role Summary")
    cleaned = cleaned.replace(/^\s{0,3}#{1,6}\s+/, '');
    // Strip trailing ATX heading hashes
    cleaned = cleaned.replace(/\s+#{1,6}\s*$/, '');
    // Strip accidental inline "###" or "##" markers used as separators/prefixes
    cleaned = cleaned.replace(/(^|\s)#{2,6}\s*/g, '$1');
    // Normalize unordered list markers to clean dot bullet
    cleaned = cleaned.replace(/^\s*[-*]\s+/, '• ');
    // Normalize spaced bullet markers like "· " or "◦ "
    cleaned = cleaned.replace(/^\s*[◦▪▸]\s+/, '• ');
    // Collapse accidental leftover "**" tokens
    cleaned = cleaned.replace(/\*\*/g, '');
    return cleaned.trimEnd();
  });

  // Remove stray horizontal rules made of --- or ***
  const filtered = lines.filter((line) => !/^\s*[-*_]{3,}\s*$/.test(line));

  // Collapse 3+ consecutive blank lines down to a single blank line
  return filtered.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function cleanBullet(item: string): string {
  return stripMarkdownHashtags(item)
    .replace(/^\s*[•\-*]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatExperienceRange(minExp: number, maxExp: number): string {
  const min = Math.max(0, Math.round(Number.isFinite(minExp) ? minExp : 0));
  const max = Math.max(min, Math.round(Number.isFinite(maxExp) ? maxExp : min));
  if (min === 0 && max === 0) return 'Fresher / Open';
  if (min === max) return `${min} years`;
  return `${min} - ${max} years`;
}

/**
 * Formats a Job Description in the exact Hireginie Talent Cloud Pvt Ltd format
 * with zero hashtags (#) or raw markdown asterisks (**).
 */
export function formatHireginieJobDescription(input: HireginieJdInput): string {
  const title = stripMarkdownHashtags(input.title || 'Open Position').trim();
  const aboutClient = stripMarkdownHashtags(input.aboutClient || '')
    .replace(/^about\s+our\s+client\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const locationText =
    Array.isArray(input.locations) && input.locations.length > 0
      ? input.locations.map((l) => stripMarkdownHashtags(l).trim()).filter(Boolean).join(', ')
      : 'India';
  const expText = formatExperienceRange(input.minExp, input.maxExp);
  const eduText =
    stripMarkdownHashtags(input.education || '')
      .replace(/^educational\s+qualification\s*:\s*/i, '')
      .trim() || 'Graduate / Equivalent practical experience';
  const aboutRole = stripMarkdownHashtags(input.aboutRole || '')
    .replace(/^about\s+the\s+role\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const respList = (input.responsibilities || []).map(cleanBullet).filter(Boolean);
  const reqList = (input.requirements || []).map(cleanBullet).filter(Boolean);

  const blocks: string[] = [
    title,
    `About Our Client: ${
      aboutClient ||
      'Our client is a growing organization focused on building reliable products and delivering strong value to customers.'
    }`,
    [
      `Job Title: ${title}`,
      `Location: ${locationText}`,
      `Experience: ${expText}`,
      `Educational Qualification: ${eduText}`,
    ].join('\n'),
    `About the role:\n${aboutRole || `We are looking for a skilled ${title} to own key deliverables, collaborate across teams, and drive measurable business outcomes.`}`,
    `Responsibilities:\n${(respList.length > 0
      ? respList
      : [
          'Own end-to-end execution of role deliverables with high quality and reliability.',
          'Collaborate closely with cross-functional stakeholders to meet team goals.',
          'Contribute to continuous improvement in workflows, quality, and documentation.',
        ]
    )
      .map((line) => `• ${line}`)
      .join('\n')}`,
    `Requirement:\n${(reqList.length > 0
      ? reqList
      : [
          `${expText} of relevant experience aligned with the role.`,
          'Strong communication, ownership, and structured problem-solving skills.',
        ]
    )
      .map((line) => `• ${line}`)
      .join('\n')}`,
    `About Hireginie: ${ABOUT_HIREGINIE_TEXT}`,
  ];

  return blocks.join('\n\n');
}

export function needsJdFormatMigration(description: string): boolean {
  const text = (description || '').trim();
  if (!text) return true;
  if (/(^|\n)\s*#{1,6}\s+/m.test(text)) return true;
  if (/###/.test(text)) return true;
  if (/\*\*/.test(text)) return true;
  if (!/About Our Client:/i.test(text)) return true;
  if (!/About the role:/i.test(text)) return true;
  if (!/Responsibilities:/i.test(text)) return true;
  if (!/Requirement:/i.test(text)) return true;
  if (!/About Hireginie:/i.test(text)) return true;
  return false;
}

/**
 * Converts any legacy markdown/freeform job description into the standardized
 * Hireginie Talent Cloud format while preserving all existing bullet points and details.
 */
export function normalizeExistingJobDescription(job: LegacyJobForJdNormalization): string {
  const raw = stripMarkdownHashtags(job.description || '');
  const lines = raw.split('\n');

  type Section =
    | 'intro'
    | 'client'
    | 'role'
    | 'responsibilities'
    | 'requirements'
    | 'benefits'
    | 'meta'
    | 'about_hireginie';

  let currentSection: Section = 'intro';
  const buckets: Record<Section, string[]> = {
    intro: [],
    client: [],
    role: [],
    responsibilities: [],
    requirements: [],
    benefits: [],
    meta: [],
    about_hireginie: [],
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Skip duplicate top title line
    if (
      currentSection === 'intro' &&
      job.title &&
      line.toLowerCase() === job.title.trim().toLowerCase()
    ) {
      continue;
    }

    // Detect labeled inline sections
    if (/^about\s+our\s+client\s*:/i.test(line)) {
      currentSection = 'client';
      const rest = line.replace(/^about\s+our\s+client\s*:/i, '').trim();
      if (rest) buckets.client.push(rest);
      continue;
    }
    if (/^about\s+hireginie\s*:/i.test(line)) {
      currentSection = 'about_hireginie';
      continue;
    }
    if (/^(job\s+title|location|experience|educational\s+qualification)\s*:/i.test(line)) {
      currentSection = 'meta';
      continue;
    }
    if (/^(role\s+summary|role\s+overview|about\s+the\s+role|summary|overview)\s*:?\s*$/i.test(line)) {
      currentSection = 'role';
      continue;
    }
    if (/^about\s+the\s+role\s*:/i.test(line)) {
      currentSection = 'role';
      const rest = line.replace(/^about\s+the\s+role\s*:/i, '').trim();
      if (rest) buckets.role.push(rest);
      continue;
    }
    if (
      /^(key\s+responsibilities|responsibilities|what\s+you('?ll|\s+will)\s+do)\s*:?\s*$/i.test(line)
    ) {
      currentSection = 'responsibilities';
      continue;
    }
    if (
      /^(requirements?|required\s+qualifications?|qualifications?|preferred\s+skills\s*(&|and)\s*mindset|what\s+we\s+look\s+for)\s*:?\s*$/i.test(
        line
      )
    ) {
      currentSection = 'requirements';
      continue;
    }
    if (/^(benefits|perks|work\s+arrangement\s*(&|and)\s*benefits)\s*:?\s*$/i.test(line)) {
      currentSection = 'benefits';
      continue;
    }

    buckets[currentSection].push(line);
  }

  const companyLabel = job.hideCompany
    ? 'Our client'
    : job.companyName?.trim() || 'Our client';
  const industryLabel = job.industry?.trim() || 'technology and business services';

  const aboutClient =
    buckets.client.join(' ').trim() ||
    (job.hideCompany
      ? `Our client is a confidential organization operating in the ${industryLabel} space, focused on building reliable solutions and scaling high-impact teams.`
      : `${companyLabel} is an organization in the ${industryLabel} space, focused on delivering dependable products and strong outcomes for its customers.`);

  const roleParagraph =
    buckets.role.join(' ').trim() ||
    buckets.intro.join(' ').trim() ||
    `We are looking for a capable ${job.title} to take ownership of key deliverables, work closely with cross-functional teams, and contribute to measurable growth.`;

  const responsibilities = buckets.responsibilities.map(cleanBullet).filter(Boolean);
  const requirements = buckets.requirements.map(cleanBullet).filter(Boolean);

  // If legacy text had benefit lines, fold concise non-salary notes carefully
  if (!job.hideBudget && buckets.benefits.length > 0) {
    for (const b of buckets.benefits.map(cleanBullet).filter(Boolean)) {
      if (!/lpa|₹|ctc|salary/i.test(b) && responsibilities.length < 10) {
        requirements.push(`Offer & workplace note: ${b}`);
      }
    }
  }

  // Enrich requirements from skills if none were parsed
  if (requirements.length === 0) {
    const expText = formatExperienceRange(job.minExp ?? 0, job.maxExp ?? 0);
    requirements.push(`${expText} of relevant experience in a similar role.`);
    if (job.skills && job.skills.length > 0) {
      requirements.push(`Hands-on proficiency with ${job.skills.slice(0, 6).join(', ')}.`);
    }
    if (job.workMode && job.locations && job.locations.length > 0) {
      requirements.push(
        `Comfortable working in a ${job.workMode} setup (${job.locations.join(', ')}).`
      );
    }
  }

  return formatHireginieJobDescription({
    title: job.title,
    aboutClient,
    locations: job.locations || [],
    minExp: job.minExp ?? 0,
    maxExp: job.maxExp ?? 0,
    education: job.education,
    aboutRole: roleParagraph,
    responsibilities,
    requirements,
  });
}

/**
 * Returns a clean 1-2 line card snippet with zero hashtags, skipping the title line.
 */
export function getJobSummarySnippet(description: string): string {
  const clean = stripMarkdownHashtags(description || '');
  if (!clean) return '';

  const roleMatch = clean.match(/About the role:\s*([\s\S]*?)(?:\n\s*Responsibilities:|$)/i);
  if (roleMatch && roleMatch[1].trim()) {
    return roleMatch[1].replace(/\s+/g, ' ').trim();
  }

  const clientMatch = clean.match(/About Our Client:\s*([\s\S]*?)(?:\n\s*Job Title:|$)/i);
  if (clientMatch && clientMatch[1].trim()) {
    return clientMatch[1].replace(/\s+/g, ' ').trim();
  }

  return clean
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' ');
}

export type ParsedJdBlock =
  | { kind: 'title'; text: string }
  | { kind: 'kv'; label: string; value: string }
  | { kind: 'labeledParagraph'; label: string; text: string }
  | { kind: 'sectionHeading'; text: string }
  | { kind: 'bullet'; text: string }
  | { kind: 'paragraph'; text: string };

/**
 * Parses a Hireginie-formatted plain-text JD into crisp visual blocks for modal rendering.
 */
export function parseJdForDisplay(description: string, fallbackTitle?: string): ParsedJdBlock[] {
  const clean = stripMarkdownHashtags(description || '');
  if (!clean) return [];

  const blocks: ParsedJdBlock[] = [];
  const lines = clean.split('\n');
  let sawFirstNonEmpty = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (!sawFirstNonEmpty) {
      sawFirstNonEmpty = true;
      if (
        (fallbackTitle && line.toLowerCase() === fallbackTitle.trim().toLowerCase()) ||
        (!line.includes(':') && line.length < 110)
      ) {
        blocks.push({ kind: 'title', text: line });
        continue;
      }
    }

    const inlineLabelMatch = line.match(
      /^(About Our Client|About Hireginie|About the role)\s*:\s*(.+)$/i
    );
    if (inlineLabelMatch) {
      blocks.push({
        kind: 'labeledParagraph',
        label: inlineLabelMatch[1],
        text: inlineLabelMatch[2].trim(),
      });
      continue;
    }

    const kvMatch = line.match(
      /^(Job Title|Location|Experience|Educational Qualification)\s*:\s*(.+)$/i
    );
    if (kvMatch) {
      blocks.push({
        kind: 'kv',
        label: kvMatch[1],
        value: kvMatch[2].trim(),
      });
      continue;
    }

    if (
      /^(About the role|Responsibilities|Requirement|Requirements|Key Responsibilities|Role Summary|Role Overview|Benefits|Work Arrangement & Benefits)\s*:?$/i.test(
        line
      )
    ) {
      blocks.push({
        kind: 'sectionHeading',
        text: line.endsWith(':') ? line : `${line}:`,
      });
      continue;
    }

    if (/^[•\-*]\s+/.test(line)) {
      blocks.push({
        kind: 'bullet',
        text: line.replace(/^[•\-*]\s+/, '').trim(),
      });
      continue;
    }

    blocks.push({ kind: 'paragraph', text: line });
  }

  return blocks;
}
