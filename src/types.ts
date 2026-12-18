export interface ResumeBreakdown {
  structure: number;
  impact: number;
  skills: number;
  experience: number;
  readability: number;
}

export interface EvaluatedResume {
  id: string;
  rank: number;
  candidateName: string;
  filename: string;
  score: number;
  rating: 'Strong' | 'Competitive' | 'Fair' | 'Needs Work' | string;
  wordCount: number;
  breakdown: ResumeBreakdown;
  matchedSkills: string[];
  actionVerbsCount: number;
  metricsCount: number;
  strengths: string[];
  improvements: string[];
  previewText: string;
}

export interface QueuedFile {
  id: string;
  file: File;
  name: string;
  size: number;
}
