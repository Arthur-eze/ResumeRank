import {useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent} from 'react';
import {
  AlertCircle,
  Download,
  FileText,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {CandidateInspector} from './components/CandidateInspector';
import {ResetConfirmModal} from './components/ResetConfirmModal';
import type {EvaluatedResume, QueuedFile} from './types';

const ROLE_PRESETS = [
  {label: 'Software Engineer', keywords: 'Python, TypeScript, React, SQL, Docker, REST API, Git'},
  {label: 'Product Manager', keywords: 'Product Management, Agile, Scrum, Jira, Roadmap, SQL, Analytics'},
  {label: 'Data Analyst', keywords: 'SQL, Python, Excel, Tableau, Power BI, Data Analysis, Statistics'},
];

const RUBRIC_GUIDE = [
  {
    title: 'Structure & Contact',
    points: '15 pts',
    description: 'Verifies email, phone or portfolio links, and clear section headings.',
  },
  {
    title: 'Impact & Metrics',
    points: '25 pts',
    description: 'Rewards quantified outcomes (%, $, scale) paired with strong action verbs.',
  },
  {
    title: 'Skills & Role Fit',
    points: '30 pts',
    description: 'Matches target role keywords or core technical and professional competencies.',
  },
  {
    title: 'Experience & Education',
    points: '20 pts',
    description: 'Checks career timeline ranges, credentials, and structured bullet points.',
  },
  {
    title: 'Readability & Length',
    points: '10 pts',
    description: 'Evaluates balanced document length (250–950 words) and clear phrasing.',
  },
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getRatingTextColor(rating: string): string {
  switch (rating) {
    case 'Strong':
      return 'text-emerald-700';
    case 'Competitive':
      return 'text-blue-700';
    case 'Fair':
      return 'text-amber-700';
    default:
      return 'text-red-700';
  }
}

export default function App() {
  const [resumes, setResumes] = useState<EvaluatedResume[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [jobKeywords, setJobKeywords] = useState('');
  const [inputMode, setInputMode] = useState<'files' | 'paste'>('files');
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [pastedName, setPastedName] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pasteTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/resumes')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.resumes)) {
          setResumes(data.resumes);
          if (data.resumes.length > 0) {
            setSelectedId(data.resumes[0].id);
          }
        }
        if (typeof data.jobKeywords === 'string') {
          setJobKeywords(data.jobKeywords);
        }
      })
      .catch(() => {
        // Ignore initial fetch error; user can still evaluate cleanly
      })
      .finally(() => {
        if (active) setIsLoadingInitial(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredResumes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return resumes;
    return resumes.filter(
      (item) =>
        item.candidateName.toLowerCase().includes(q) ||
        item.filename.toLowerCase().includes(q) ||
        item.matchedSkills.some((s) => s.toLowerCase().includes(q)),
    );
  }, [resumes, searchQuery]);

  const selectedResume = useMemo(() => {
    if (resumes.length === 0) return null;
    return resumes.find((r) => r.id === selectedId) ?? resumes[0];
  }, [resumes, selectedId]);

  const stats = useMemo(() => {
    if (resumes.length === 0) {
      return {count: 0, topScore: 0, averageScore: 0, leaderName: '—'};
    }
    const top = resumes[0];
    const avg = Math.round(resumes.reduce((acc, r) => acc + r.score, 0) / resumes.length);
    return {
      count: resumes.length,
      topScore: top.score,
      averageScore: avg,
      leaderName: top.candidateName,
    };
  }, [resumes]);

  function addFilesToQueue(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage(null);
    const allowedExtensions = ['.pdf', '.docx', '.txt', '.md'];
    const validFiles: QueuedFile[] = [];
    const rejected: string[] = [];

    Array.from(fileList).forEach((file, idx) => {
      const lower = file.name.toLowerCase();
      if (allowedExtensions.some((ext) => lower.endsWith(ext))) {
        validFiles.push({
          id: `${file.name}_${file.size}_${Date.now()}_${idx}`,
          file,
          name: file.name,
          size: file.size,
        });
      } else {
        rejected.push(file.name);
      }
    });

    if (rejected.length > 0) {
      setErrorMessage(
        `Unsupported file format: ${rejected.join(', ')}. Please upload PDF, DOCX, TXT, or MD files.`,
      );
    }

    if (validFiles.length > 0) {
      setQueuedFiles((prev) => [...prev, ...validFiles]);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    addFilesToQueue(event.target.files);
    event.target.value = '';
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    addFilesToQueue(event.dataTransfer.files);
  }

  function removeQueuedFile(id: string) {
    setQueuedFiles((prev) => prev.filter((f) => f.id !== id));
  }

  async function handleEvaluate() {
    setErrorMessage(null);

    if (inputMode === 'files' && queuedFiles.length === 0) {
      setErrorMessage('Add at least one resume file to evaluate.');
      return;
    }

    if (inputMode === 'paste' && pastedText.trim().length < 20) {
      setErrorMessage('Paste at least a few lines of resume text before evaluating.');
      return;
    }

    setIsEvaluating(true);
    try {
      const submissions =
        inputMode === 'files'
          ? await Promise.all(
              queuedFiles.map(async (item) => ({
                id: item.id,
                filename: item.name,
                contentBase64: await fileToBase64(item.file),
              })),
            )
          : [
              {
                id: `paste_${Date.now()}`,
                filename: pastedName.trim() ? `${pastedName.trim()} (Pasted)` : 'Pasted Resume',
                candidateName: pastedName.trim(),
                rawText: pastedText,
              },
            ];

      const response = await fetch('/api/evaluate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          jobKeywords,
          submissions,
        }),
      });

      const data = (await response.json()) as {
        resumes?: EvaluatedResume[];
        errors?: string[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || 'Evaluation failed.');
      }

      const updated = data.resumes ?? [];
      setResumes(updated);
      if (updated.length > 0) {
        setSelectedId(updated[0].id);
      }

      if (inputMode === 'files') {
        setQueuedFiles([]);
      } else {
        setPastedName('');
        setPastedText('');
      }

      if (Array.isArray(data.errors) && data.errors.length > 0) {
        setErrorMessage(data.errors.join(' '));
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to evaluate resumes.');
    } finally {
      setIsEvaluating(false);
    }
  }

  async function handleDeleteResume(id: string) {
    setErrorMessage(null);
    try {
      const response = await fetch(`/api/resumes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = (await response.json()) as {resumes?: EvaluatedResume[]; error?: string};
      if (!response.ok) {
        throw new Error(data.error || 'Failed to remove candidate.');
      }
      const next = data.resumes ?? [];
      setResumes(next);
      if (selectedId === id) {
        setSelectedId(next.length > 0 ? next[0].id : null);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to remove candidate.');
    }
  }

  async function handleConfirmReset() {
    setIsResetting(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/reset', {method: 'POST'});
      if (!response.ok) {
        throw new Error('Failed to reset workspace.');
      }
      setResumes([]);
      setSelectedId(null);
      setQueuedFiles([]);
      setPastedName('');
      setPastedText('');
      setJobKeywords('');
      setSearchQuery('');
      setIsResetModalOpen(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to reset workspace.');
      setIsResetModalOpen(false);
    } finally {
      setIsResetting(false);
    }
  }

  async function handleDownloadPdf() {
    if (resumes.length === 0) return;
    setErrorMessage(null);
    setIsExportingPdf(true);
    try {
      const response = await fetch('/api/export-pdf', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({resumes, jobKeywords}),
      });
      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as {error?: string};
        throw new Error(errData.error || 'PDF export failed.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'ranked-resumes-report.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to download PDF report.');
    } finally {
      setIsExportingPdf(false);
    }
  }

  const canEvaluate =
    !isEvaluating &&
    ((inputMode === 'files' && queuedFiles.length > 0) ||
      (inputMode === 'paste' && pastedText.trim().length >= 20));

  return (
    <div className="min-h-screen bg-gradient-to-b from-cyan-50/50 via-slate-50 to-sky-50/50 text-slate-900">
      {/* Top Bar: 3-Zone Contract */}
      <header className="border-t-2 border-t-cyan-500 border-b border-sky-200/80 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-sky-950 whitespace-nowrap shrink-0"
          >
            Resume<span className="text-cyan-600">Rank</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#submit"
              className="transition-colors hover:text-blue-700 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Submit Resumes
            </a>
            <a
              href="#rankings"
              className="transition-colors hover:text-blue-700 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Ranked Results
            </a>
            <a
              href="#rubric"
              className="transition-colors hover:text-blue-700 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Scoring Rubric
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={resumes.length === 0 || isExportingPdf}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-600 px-4 py-2 text-sm font-medium text-white transition-all hover:from-blue-700 hover:to-cyan-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 disabled:cursor-not-allowed disabled:bg-none disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{isExportingPdf ? 'Building PDF...' : 'Download PDF'}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-7xl px-6 py-8">
        {/* Clean Editorial Intro */}
        <section className="mb-8 flex flex-col justify-between gap-4 border-b border-sky-200/80 pb-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight text-sky-950 [text-wrap:balance] sm:text-4xl">
              Evaluate and rank resumes out of 100
            </h1>
            <p className="mt-2 text-base leading-relaxed text-slate-600">
              Upload multiple resumes or paste candidate text to score structure, impact, and role fit, compare rankings side by side, and export a PDF summary.
            </p>
          </div>

          {resumes.length > 0 && (
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setIsResetModalOpen(true)}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          )}
        </section>

        {/* Main Two-Column Workbench */}
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left Column: Submission Panel */}
          <section
            id="submit"
            aria-label="Resume submission"
            className="rounded-xl border border-sky-200/80 bg-white p-6 lg:col-span-5"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-lg font-semibold text-sky-950">Submit Resumes</h2>
              <span className="text-xs text-sky-700/75">PDF · DOCX · TXT · MD</span>
            </div>

            {/* Target Role / Keywords */}
            <div className="mt-5">
              <label htmlFor="job-keywords" className="block text-sm font-medium text-slate-700">
                Target role or keywords <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="job-keywords"
                type="text"
                value={jobKeywords}
                onChange={(e) => setJobKeywords(e.target.value)}
                placeholder="e.g. Python, React, SQL, Project Management"
                className="mt-1.5 w-full rounded-lg border border-sky-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">Presets:</span>
                {ROLE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setJobKeywords(preset.keywords)}
                    className="rounded-md border border-sky-200 bg-sky-50/70 px-2.5 py-1 text-xs font-medium text-sky-900 transition-colors hover:border-cyan-300 hover:bg-cyan-50 whitespace-nowrap shrink-0"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Segmented Mode Control */}
            <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-sky-100/70 p-1">
              <button
                type="button"
                onClick={() => {
                  setInputMode('files');
                  setErrorMessage(null);
                }}
                className={`min-h-9 rounded-md px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  inputMode === 'files'
                    ? 'bg-white text-sky-950 shadow-xs'
                    : 'text-slate-600 hover:text-sky-950'
                }`}
              >
                Upload Files
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode('paste');
                  setErrorMessage(null);
                }}
                className={`min-h-9 rounded-md px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  inputMode === 'paste'
                    ? 'bg-white text-sky-950 shadow-xs'
                    : 'text-slate-600 hover:text-sky-950'
                }`}
              >
                Paste Text
              </button>
            </div>

            {inputMode === 'files' ? (
              <div className="mt-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 ${
                    isDragging
                      ? 'border-cyan-500 bg-cyan-50/80'
                      : 'border-sky-300 bg-sky-50/45 hover:border-cyan-400 hover:bg-cyan-50/50'
                  }`}
                >
                  <Upload className="h-6 w-6 text-cyan-600" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-sky-950">
                    Drop multiple resumes here, or click to browse
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Select several files at once to score and rank them together
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.txt,.md"
                    onChange={handleFileChange}
                    className="sr-only"
                    aria-label="Upload resume files"
                  />
                </div>

                {queuedFiles.length > 0 && (
                  <div className="mt-4 divide-y divide-sky-100 border-t border-sky-200/80">
                    {queuedFiles.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileText className="h-4 w-4 shrink-0 text-cyan-600" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-800">{item.name}</p>
                            <p className="font-mono text-xs tabular-nums text-slate-400">
                              {formatBytes(item.size)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeQueuedFile(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-sky-50 hover:text-slate-700"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div>
                  <label htmlFor="candidate-name" className="block text-sm font-medium text-slate-700">
                    Candidate name <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    id="candidate-name"
                    type="text"
                    value={pastedName}
                    onChange={(e) => setPastedName(e.target.value)}
                    placeholder="Auto-detected from top of resume if left blank"
                    className="mt-1.5 w-full rounded-lg border border-sky-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                  />
                </div>
                <div>
                  <label htmlFor="paste-resume-text" className="block text-sm font-medium text-slate-700">
                    Resume content
                  </label>
                  <textarea
                    ref={pasteTextareaRef}
                    id="paste-resume-text"
                    rows={7}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Paste full resume text including experience, metrics, skills, and education..."
                    className="mt-1.5 w-full rounded-lg border border-sky-200 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                  />
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleEvaluate}
              disabled={!canEvaluate}
              className="mt-5 flex min-h-11 w-full items-center justify-center rounded-lg bg-gradient-to-r from-blue-600 to-cyan-600 px-4 py-2.5 text-sm font-medium text-white transition-all hover:from-blue-700 hover:to-cyan-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 disabled:cursor-not-allowed disabled:bg-none disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap"
            >
              {isEvaluating
                ? 'Evaluating with Python...'
                : inputMode === 'files' && queuedFiles.length > 1
                  ? `Evaluate & Rank ${queuedFiles.length} Resumes`
                  : 'Evaluate & Rank Resume'}
            </button>
          </section>

          {/* Right Column: Rankings & Inspector */}
          <section id="rankings" aria-label="Ranked evaluation results" className="lg:col-span-7">
            <div className="overflow-hidden rounded-xl border border-sky-200/80 bg-white">
              {/* Panel Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-sky-200/80 bg-gradient-to-r from-white to-cyan-50/35 px-6 py-4">
                <div>
                  <h2 className="text-lg font-semibold text-sky-950">Ranked Leaderboard</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <span className="font-mono tabular-nums">{resumes.length}</span>{' '}
                    {resumes.length === 1 ? 'resume evaluated' : 'resumes evaluated'}
                    <span aria-hidden="true"> · </span>
                    <span>Sorted highest to lowest score</span>
                  </p>
                </div>

                {resumes.length > 0 && (
                  <div className="flex items-center gap-2.5">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter candidates..."
                        aria-label="Filter ranked candidates"
                        className="min-h-9 w-44 rounded-lg border border-sky-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none sm:w-52"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsResetModalOpen(true)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  </div>
                )}
              </div>

              {isLoadingInitial ? (
                <div className="space-y-3 p-6">
                  <div className="h-10 animate-pulse rounded-lg bg-sky-100/70" />
                  <div className="h-10 animate-pulse rounded-lg bg-sky-100/70" />
                  <div className="h-10 animate-pulse rounded-lg bg-sky-100/70" />
                </div>
              ) : resumes.length === 0 ? (
                /* Empty State */
                <div className="px-6 py-16 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-700">
                    <FileText className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-sky-950">No resumes evaluated yet</h3>
                  <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-500">
                    Upload one or more resume files on the left—or switch to Paste Text—to generate scores out of 100, compare rankings, and download a PDF report.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setInputMode('files');
                        fileInputRef.current?.click();
                      }}
                      className="min-h-10 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-600 px-4 py-2 text-sm font-medium text-white transition-all hover:from-blue-700 hover:to-cyan-700 whitespace-nowrap shrink-0"
                    >
                      Select Resume Files
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInputMode('paste');
                        setTimeout(() => pasteTextareaRef.current?.focus(), 50);
                      }}
                      className="min-h-10 rounded-lg border border-sky-200 bg-white px-4 py-2 text-sm font-medium text-sky-950 transition-colors hover:bg-sky-50 whitespace-nowrap shrink-0"
                    >
                      Paste Text Instead
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* 4-Column Summary Strip */}
                  <div className="grid grid-cols-2 divide-y divide-sky-100 border-b border-sky-200/80 bg-cyan-50/35 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                    <div className="px-5 py-3.5">
                      <div className="text-xs text-slate-500">Submitted</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-sky-950">
                        {stats.count}
                      </div>
                    </div>
                    <div className="px-5 py-3.5">
                      <div className="text-xs text-slate-500">Top Score</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-blue-700">
                        {stats.topScore}
                        <span className="text-xs font-normal text-slate-400"> / 100</span>
                      </div>
                    </div>
                    <div className="px-5 py-3.5">
                      <div className="text-xs text-slate-500">Average Score</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-cyan-700">
                        {stats.averageScore}
                        <span className="text-xs font-normal text-slate-400"> / 100</span>
                      </div>
                    </div>
                    <div className="px-5 py-3.5">
                      <div className="text-xs text-slate-500">Top Ranked</div>
                      <div className="mt-0.5 truncate text-sm font-semibold text-sky-950">
                        {stats.leaderName}
                      </div>
                    </div>
                  </div>

                  {/* High-Density Ranked Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-sky-200/80 text-xs font-medium text-slate-500">
                          <th className="px-6 py-3">Rank</th>
                          <th className="px-4 py-3">Candidate</th>
                          <th className="px-4 py-3 text-right">Score</th>
                          <th className="px-4 py-3">Assessment</th>
                          <th className="px-6 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sky-100 text-sm">
                        {filteredResumes.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-6 py-8 text-center text-sm text-slate-500">
                              No candidates match "{searchQuery}".
                            </td>
                          </tr>
                        ) : (
                          filteredResumes.map((item) => {
                            const isSelected = selectedResume?.id === item.id;
                            return (
                              <tr
                                key={item.id}
                                onClick={() => setSelectedId(item.id)}
                                className={`cursor-pointer transition-colors ${
                                  isSelected ? 'bg-cyan-50/70' : 'hover:bg-sky-50/60'
                                }`}
                              >
                                <td className="px-6 py-3.5 font-mono text-sm font-semibold tabular-nums text-blue-700">
                                  #{item.rank}
                                </td>
                                <td className="px-4 py-3.5">
                                  <div className="font-medium text-sky-950">{item.candidateName}</div>
                                  <div className="text-xs text-slate-500">
                                    {item.filename} · <span className="font-mono tabular-nums">{item.wordCount}w</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 text-right">
                                  <div className="inline-flex items-center justify-end gap-3">
                                    <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-sky-100 sm:block">
                                      <div
                                        className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-500"
                                        style={{width: `${item.score}%`}}
                                      />
                                    </div>
                                    <span className="font-mono font-semibold tabular-nums text-sky-950">
                                      {item.score}
                                      <span className="font-normal text-slate-400">/100</span>
                                    </span>
                                  </div>
                                </td>
                                <td className={`px-4 py-3.5 text-xs font-semibold ${getRatingTextColor(item.rating)}`}>
                                  {item.rating}
                                </td>
                                <td className="px-6 py-3.5 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteResume(item.id);
                                    }}
                                    aria-label={`Remove ${item.candidateName}`}
                                    className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                                  >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Selected Candidate Breakdown */}
                  {selectedResume && <CandidateInspector resume={selectedResume} />}
                </>
              )}
            </div>
          </section>
        </div>

        {/* Transparent 100-Point Scoring Rubric */}
        <section id="rubric" className="mt-12 border-t border-sky-200/80 pt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-sky-950">100-Point Scoring Rubric</h2>
            <span className="text-xs text-slate-500">Evaluated consistently on the Python backend</span>
          </div>

          <div className="mt-4 grid grid-cols-1 divide-y divide-sky-100 rounded-xl border border-sky-200/80 bg-white md:grid-cols-5 md:divide-x md:divide-y-0">
            {RUBRIC_GUIDE.map((item) => (
              <div key={item.title} className="p-5">
                <div className="font-mono text-xs font-semibold tabular-nums text-cyan-700">{item.points}</div>
                <h3 className="mt-1 text-sm font-semibold text-sky-950">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.description}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <ResetConfirmModal
        isOpen={isResetModalOpen}
        resumeCount={resumes.length}
        isResetting={isResetting}
        onCancel={() => setIsResetModalOpen(false)}
        onConfirm={handleConfirmReset}
      />
    </div>
  );
}
