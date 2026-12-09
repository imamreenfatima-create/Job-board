import React, { useMemo, useState } from 'react';
import { Filter, Plus, Search, Tag, X } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { callRpc } from '../lib/api';
import type { Application, ApplicationTag } from '../types';

export const SOURCE_TAG_PRESETS = [
  'Inbound Portal',
  'LinkedIn',
  'GitHub',
  'Referral',
  'Direct Outreach',
  'Campus',
  'Agency',
];

const CATEGORY_LABEL: Record<ApplicationTag['category'], string> = {
  skill: 'Skill',
  source: 'Source',
  custom: 'Custom',
};

export function CandidateTagFilterBar({
  applications,
  selectedTags,
  categoryFilter,
  filteredCount,
  onToggleTag,
  onCategoryChange,
  onClearAll,
}: {
  applications: Application[];
  selectedTags: string[];
  categoryFilter: 'all' | ApplicationTag['category'];
  filteredCount: number;
  onToggleTag: (label: string) => void;
  onCategoryChange: (cat: 'all' | ApplicationTag['category']) => void;
  onClearAll: () => void;
}) {
  const [tagSearch, setTagSearch] = useState('');

  const aggregatedTags = useMemo(() => {
    const map = new Map<
      string,
      { label: string; category: ApplicationTag['category']; count: number }
    >();
    for (const app of applications) {
      const seenInApp = new Set<string>();
      for (const t of app.tags || []) {
        const key = t.label.toLowerCase();
        if (seenInApp.has(key)) continue;
        seenInApp.add(key);
        const prev = map.get(key);
        if (prev) {
          prev.count += 1;
        } else {
          map.set(key, { label: t.label, category: t.category, count: 1 });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    });
  }, [applications]);

  const visibleTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    return aggregatedTags.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (q && !t.label.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [aggregatedTags, categoryFilter, tagSearch]);

  const selectedLower = new Set(selectedTags.map((s) => s.toLowerCase()));
  const hasFilters = selectedTags.length > 0 || categoryFilter !== 'all' || tagSearch.trim() !== '';

  return (
    <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hg-fg)]">
            <Filter className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
            Candidate Tag Filter
          </span>

          <div className="flex items-center gap-1 p-0.5 rounded-[3px] bg-[var(--hg-muted)]">
            {(
              [
                ['all', 'All Tags'],
                ['skill', 'Skills'],
                ['source', 'Sources'],
                ['custom', 'Custom'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onCategoryChange(key)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-[2px] cursor-pointer whitespace-nowrap shrink-0 ${
                  categoryFilter === key
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                    : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
            Showing {filteredCount} of {applications.length} applicant(s)
          </span>
        </div>

        <div className="flex items-center gap-2">
          {aggregatedTags.length > 4 && (
            <div className="relative">
              <Search className="w-3 h-3 text-[var(--hg-muted-fg)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Filter tags by name"
                value={tagSearch}
                onChange={(e) => setTagSearch(e.target.value)}
                placeholder="Find tag..."
                className="pl-7 pr-2.5 py-1 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] w-36"
              />
            </div>
          )}
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setTagSearch('');
                onClearAll();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-[11px] font-semibold text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-3 h-3" />
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {visibleTags.length === 0 ? (
        <p className="text-xs text-[var(--hg-muted-fg)]">
          {aggregatedTags.length === 0
            ? 'No candidate tags assigned yet. Inspect any candidate card to add skill or source tags.'
            : 'No tags match the selected category or search.'}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {visibleTags.map((tag) => {
            const isSelected = selectedLower.has(tag.label.toLowerCase());
            return (
              <button
                key={`${tag.category}:${tag.label}`}
                type="button"
                onClick={() => onToggleTag(tag.label)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border text-xs cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'border-[var(--hg-primary)] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] font-semibold'
                    : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] hover:border-[var(--hg-accent)]'
                }`}
              >
                <span
                  className={`text-[10px] uppercase tracking-wider ${
                    isSelected ? 'opacity-80' : 'text-[var(--hg-muted-fg)]'
                  }`}
                >
                  {CATEGORY_LABEL[tag.category]}
                </span>
                <span>{tag.label}</span>
                <span
                  className={`font-mono-tabular text-[11px] ${
                    isSelected ? 'opacity-85' : 'text-[var(--hg-muted-fg)]'
                  }`}
                >
                  ({tag.count})
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function CandidateTagEditor({
  application,
  onUpdated,
}: {
  application: Application;
  onUpdated: (updated: Application) => void;
}) {
  const { pushToast } = useToast();
  const [labelInput, setLabelInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<ApplicationTag['category']>('skill');
  const [saving, setSaving] = useState(false);

  const currentTags = application.tags || [];
  const currentSet = new Set(currentTags.map((t) => t.label.toLowerCase()));

  const persistTags = async (nextTags: ApplicationTag[]) => {
    setSaving(true);
    try {
      const res = await callRpc<{ application: Application }>('applications.updateTags', {
        applicationId: application.id,
        tags: nextTags,
      });
      onUpdated({ ...application, tags: res.application.tags });
    } catch (err: any) {
      pushToast({ title: err.message || 'Could not update tags', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const addTag = async (label: string, category: ApplicationTag['category']) => {
    const clean = label.trim().slice(0, 40);
    if (!clean) return;
    if (currentSet.has(clean.toLowerCase())) {
      pushToast({ title: `Tag "${clean}" is already applied`, variant: 'info' });
      return;
    }
    if (currentTags.length >= 15) {
      pushToast({ title: 'Maximum 15 tags per applicant', variant: 'error' });
      return;
    }
    await persistTags([...currentTags, { label: clean, category }]);
    setLabelInput('');
  };

  const removeTag = async (label: string) => {
    const next = currentTags.filter((t) => t.label.toLowerCase() !== label.toLowerCase());
    await persistTags(next);
  };

  const skillSuggestions = useMemo(() => {
    const pool = [
      ...(application.candidateProfile?.skills || []),
      ...(application.job?.skills || []),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of pool) {
      const clean = s.trim();
      const key = clean.toLowerCase();
      if (!clean || seen.has(key) || currentSet.has(key)) continue;
      seen.add(key);
      out.push(clean);
      if (out.length >= 8) break;
    }
    return out;
  }, [application.candidateProfile?.skills, application.job?.skills, currentTags]);

  const sourceSuggestions = useMemo(
    () => SOURCE_TAG_PRESETS.filter((s) => !currentSet.has(s.toLowerCase())),
    [currentTags]
  );

  return (
    <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold flex items-center gap-1.5">
          <Tag className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
          Candidate Tags (Skills & Source)
        </p>
        <span className="font-mono-tabular text-[11px] text-[var(--hg-muted-fg)]">
          {currentTags.length}/15 tags
        </span>
      </div>

      {/* Assigned Tags */}
      {currentTags.length === 0 ? (
        <p className="text-xs text-[var(--hg-muted-fg)] italic">
          No tags assigned yet. Add skill or source tags below to filter this candidate in the pipeline.
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {currentTags.map((t) => (
            <button
              key={`${t.category}:${t.label}`}
              type="button"
              disabled={saving}
              onClick={() => removeTag(t.label)}
              title="Click to remove tag"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-danger)] text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <span className="text-[10px] uppercase tracking-wider text-[var(--hg-accent)] font-semibold">
                {CATEGORY_LABEL[t.category]}
              </span>
              <span className="font-medium text-[var(--hg-fg)]">{t.label}</span>
              <X className="w-3 h-3 text-[var(--hg-muted-fg)]" />
            </button>
          ))}
        </div>
      )}

      {/* Custom Tag Input */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <select
          aria-label="Tag category"
          value={categoryInput}
          onChange={(e) => setCategoryInput(e.target.value as ApplicationTag['category'])}
          className="px-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
        >
          <option value="skill">Skill Tag</option>
          <option value="source">Source Tag</option>
          <option value="custom">Custom Tag</option>
        </select>
        <input
          type="text"
          value={labelInput}
          onChange={(e) => setLabelInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTag(labelInput, categoryInput);
            }
          }}
          placeholder="e.g. Distributed Systems or AngelList..."
          className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
        />
        <button
          type="button"
          disabled={saving || !labelInput.trim()}
          onClick={() => addTag(labelInput, categoryInput)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Tag
        </button>
      </div>

      {/* 1-Click Skill & Source Presets */}
      {(skillSuggestions.length > 0 || sourceSuggestions.length > 0) && (
        <div className="space-y-2 pt-2 border-t border-[var(--hg-border)]/70 text-[11px]">
          {skillSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[var(--hg-muted-fg)] font-semibold mr-1">
                Quick Skills:
              </span>
              {skillSuggestions.map((skill) => (
                <button
                  key={`s:${skill}`}
                  type="button"
                  disabled={saving}
                  onClick={() => addTag(skill, 'skill')}
                  className="px-2 py-0.5 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)] text-[var(--hg-fg)] cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  + {skill}
                </button>
              ))}
            </div>
          )}
          {sourceSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[var(--hg-muted-fg)] font-semibold mr-1">
                Quick Sources:
              </span>
              {sourceSuggestions.map((src) => (
                <button
                  key={`src:${src}`}
                  type="button"
                  disabled={saving}
                  onClick={() => addTag(src, 'source')}
                  className="px-2 py-0.5 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)] text-[var(--hg-fg)] cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  + {src}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
