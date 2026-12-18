import express from 'express';
import {spawn} from 'child_process';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

    py.on('error', reject);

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

  app.post('/api/evaluate', async (req, res) => {
    try {
      const body = req.body as {
        jobKeywords?: string;
        existingResumes?: unknown[];
        submissions?: unknown[];
      };

      const submissions = Array.isArray(body.submissions) ? body.submissions : [];
      if (submissions.length === 0) {
        res.status(400).json({error: 'Please upload at least one resume file or paste resume text.'});
        return;
      }

      const result = await runPythonBackend<{
        resumes: unknown[];
        addedCount: number;
        errors: string[];
      }>({
        action: 'evaluate',
        jobKeywords: typeof body.jobKeywords === 'string' ? body.jobKeywords : '',
        existingResumes: Array.isArray(body.existingResumes) ? body.existingResumes : [],
        submissions,
      });

      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to evaluate resumes.',
      });
    }
  });

  app.post('/api/export-pdf', async (req, res) => {
    try {
      const body = req.body as {
        resumes?: unknown[];
        jobKeywords?: string;
      };
      const resumes = Array.isArray(body.resumes) ? body.resumes : [];
      if (resumes.length === 0) {
        res.status(400).json({error: 'No evaluated resumes available to export.'});
        return;
      }

      const result = await runPythonBackend<{pdfBase64: string}>({
        action: 'export_pdf',
        resumes,
        jobKeywords: typeof body.jobKeywords === 'string' ? body.jobKeywords : '',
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
