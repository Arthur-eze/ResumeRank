import {CheckCircle2, ArrowUpRight} from 'lucide-react';
import type {EvaluatedResume} from '../types';

interface CandidateInspectorProps {
  resume: EvaluatedResume;
}

const RUBRIC_ROWS = [
  {key: 'structure', label: 'Structure & Contact', max: 15},
  {key: 'impact', label: 'Impact & Metrics', max: 25},
  {key: 'skills', label: 'Skills & Role Fit', max: 30},
  {key: 'experience', label: 'Experience & Education', max: 20},
  {key: 'readability', label: 'Readability & Length', max: 10},
] as const;

export function CandidateInspector({resume}: CandidateInspectorProps) {
  return (
    <div className="border-t border-sky-200/80 bg-white px-6 py-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-sky-100 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-medium tabular-nums text-blue-700">Rank #{resume.rank}</span>
            <span aria-hidden="true">·</span>
            <span>{resume.filename}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{resume.wordCount} words</span>
          </div>
          <h3 className="mt-1 text-lg font-semibold text-sky-950">{resume.candidateName}</h3>
        </div>

        <div className="text-right">
          <div className="font-mono text-2xl font-semibold tabular-nums text-sky-950">
            {resume.score}
            <span className="text-sm font-normal text-slate-400"> / 100</span>
          </div>
          <div className="text-xs font-medium text-cyan-700">{resume.rating}</div>
        </div>
      </div>

      {/* Category Breakdown */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-5">
        {RUBRIC_ROWS.map((item) => {
          const val = resume.breakdown[item.key];
          const pct = Math.round((val / item.max) * 100);
          return (
            <div key={item.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-medium text-slate-600">{item.label}</span>
                <span className="font-mono font-medium tabular-nums text-sky-950 shrink-0">
                  {val}/{item.max}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-sky-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-500 transition-all duration-300"
                  style={{width: `${pct}%`}}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Matched Skills (Unboxed inline text) */}
      <div className="mt-5 border-t border-sky-100 pt-4 text-xs leading-relaxed text-slate-600">
        <span className="font-medium text-sky-950">Detected skills: </span>
        {resume.matchedSkills.length > 0 ? (
          <span>{resume.matchedSkills.join(' · ')}</span>
        ) : (
          <span className="text-slate-400">No standard or target keywords matched</span>
        )}
      </div>

      {/* Strengths & Improvements */}
      <div className="mt-5 grid grid-cols-1 gap-6 border-t border-sky-100 pt-5 md:grid-cols-2">
        <div>
          <h4 className="text-xs font-semibold tracking-wide text-slate-900">Key Strengths</h4>
          <ul className="mt-2.5 space-y-2">
            {resume.strengths.length > 0 ? (
              resume.strengths.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 text-sm leading-relaxed text-slate-700">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))
            ) : (
              <li className="text-sm text-slate-400">No standout strengths identified yet.</li>
            )}
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold tracking-wide text-slate-900">Suggested Improvements</h4>
          <ul className="mt-2.5 space-y-2">
            {resume.improvements.length > 0 ? (
              resume.improvements.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 text-sm leading-relaxed text-slate-700">
                  <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))
            ) : (
              <li className="text-sm text-slate-400">Strong overall presentation across all rubric areas.</li>
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
