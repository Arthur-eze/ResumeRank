import express from 'express';
import {spawn} from 'child_process';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ResumeBreakdown {
  structure: number;
  impact: number;
  skills: number;
  experience: number;
  readability: number;
}

interface EvaluatedResume {
  id: string;
  rank: number;
  candidateName: string;
  filename: string;
  score: number;
  rating: string;
  wordCount: number;
  breakdown: ResumeBreakdown;
  matchedSkills: string[];
  actionVerbsCount: number;
  metricsCount: number;
  strengths: string[];
  improvements: string[];
  previewText: string;
}

let sessionResumes: EvaluatedResume[] = [];
let sessionJobKeywords = '';

function runPythonBackend<T>(payload: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.resolve(__dirname, 'backend', 'evaluator.py');
    const py = spawn('python3', [scriptPath], {stdio: ['pipe', 'pipe', 'pipe']});

    let stdout = '';
    let stderr = '';

    py.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });

    py.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

    py.on('error', (err) => {
      reject(err);
    });

    py.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `Python process exited with code ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout) as T);
      } catch (err) {
        reject(new Error(`Invalid JSON from Python backend: ${String(err)}`));
      }
    });

    py.stdin.write(JSON.stringify(payload));
    py.stdin.end();
  });
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({limit: '25mb'}));

  app.get('/api/resumes', (_req, res) => {
    res.json({
      resumes: sessionResumes,
      jobKeywords: sessionJobKeywords,
    });
  });

  app.post('/api/evaluate', async (req, res) => {
    try {
      const body = req.body as {
        jobKeywords?: string;
        submissions?: Array<{
          id?: string;
          filename?: string;
          candidateName?: string;
          contentBase64?: string;
          rawText?: string;
        }>;
      };

      const submissions = Array.isArray(body.submissions) ? body.submissions : [];
      if (submissions.length === 0) {
        res.status(400).json({error: 'Please upload at least one resume file or paste resume text.'});
        return;
      }

      if (typeof body.jobKeywords === 'string') {
        sessionJobKeywords = body.jobKeywords;
      }

      const result = await runPythonBackend<{
        resumes: EvaluatedResume[];
        addedCount: number;
        errors: string[];
      }>({
        action: 'evaluate',
        jobKeywords: sessionJobKeywords,
        existingResumes: sessionResumes,
        submissions,
      });

      sessionResumes = result.resumes;
      res.json({
        resumes: sessionResumes,
        jobKeywords: sessionJobKeywords,
        addedCount: result.addedCount,
        errors: result.errors,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to evaluate resumes.',
      });
    }
  });

  app.delete('/api/resumes/:id', async (req, res) => {
    try {
      const {id} = req.params;
      const remaining = sessionResumes.filter((item) => item.id !== id);
      const result = await runPythonBackend<{resumes: EvaluatedResume[]}>({
        action: 'rank',
        resumes: remaining,
      });
      sessionResumes = result.resumes;
      res.json({resumes: sessionResumes});
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update rankings.',
      });
    }
  });

  app.post('/api/reset', (_req, res) => {
    sessionResumes = [];
    sessionJobKeywords = '';
    res.json({resumes: [], jobKeywords: ''});
  });

  app.post('/api/export-pdf', async (req, res) => {
    try {
      const body = req.body as {
        resumes?: EvaluatedResume[];
        jobKeywords?: string;
      };
      const targetResumes =
        Array.isArray(body.resumes) && body.resumes.length > 0 ? body.resumes : sessionResumes;

      if (targetResumes.length === 0) {
        res.status(400).json({error: 'No evaluated resumes available to export.'});
        return;
      }

      const result = await runPythonBackend<{pdfBase64: string}>({
        action: 'export_pdf',
        resumes: targetResumes,
        jobKeywords: typeof body.jobKeywords === 'string' ? body.jobKeywords : sessionJobKeywords,
      });

      const pdfBuffer = Buffer.from(result.pdfBase64, 'base64');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="ranked-resumes-report.pdf"');
      res.send(pdfBuffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate PDF report.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
