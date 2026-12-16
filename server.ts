import 'dotenv/config';
import express from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const SAMPLE_PHOTO_URL =
  'https://lh3.googleusercontent.com/aida/ALJJyrBkLSp4lhvSve0iczV-X4zouDsYY-oanXHK_bRDtC8EpFVDGcXYiosb65tPwHSyEYn1rKwgyzjrsh-_X4rHLfIui2phSi_rbqnKY78h6siESq-rr0_ndUfzX-TUirSGrI-osuvuYdAQBX91zG3nX5hOFmfiy4YFVZgH0Nb-ots5iS4FUla6UsfytiDmwZPk9h5WjVI2upaw_bkEZWOx2dc0oj0l8T_I-V_tUQKB-TjV25zCGywL2tgZi6kAb56T';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

interface AnalyzePhotoBody {
  imageBase64?: unknown;
  mimeType?: unknown;
  locationHint?: unknown;
  coordinates?: unknown;
}

interface PhotoAnalysisResult {
  title: string;
  description: string;
  keywords: string[];
  suggestedLocationName: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({limit: '36mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  // Serves the default Big Sur sample photo bytes cleanly so browser EXIF writing
  // works without cross-origin restrictions. Uses a fixed, hardcoded URL only.
  app.get('/api/sample-photo', async (_req, res) => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const upstream = await fetch(SAMPLE_PHOTO_URL, {
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        res.status(502).json({error: 'Unable to fetch sample photo'});
        return;
      }

      const arrayBuffer = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buffer);
    } catch {
      res.status(502).json({error: 'Unable to load sample photo'});
    }
  });

  app.post('/api/gemini/analyze-photo', async (req, res) => {
    try {
      const body = (req.body || {}) as AnalyzePhotoBody;
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

      if (!imageBase64) {
        res.status(400).json({error: 'Image data is required.'});
        return;
      }
      if (imageBase64.length > 34 * 1024 * 1024) {
        res.status(413).json({error: 'Image payload exceeds 25 MB limit.'});
        return;
      }
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({error: 'Unsupported image format. Please use JPG, PNG, WebP, or HEIC.'});
        return;
      }

      const locationHint =
        typeof body.locationHint === 'string' && body.locationHint.trim().length > 0
          ? body.locationHint.trim().slice(0, 120)
          : '';
      const coordinates =
        typeof body.coordinates === 'string' && body.coordinates.trim().length > 0
          ? body.coordinates.trim().slice(0, 64)
          : '';

      const contextLines: string[] = [
        'Analyze this photograph and generate clean, accurate EXIF metadata fields.',
        'Provide:',
        '1. title: A concise, evocative photo title (5 to 10 words, Title Case, no trailing period).',
        '2. description: A vivid 1 to 2 sentence EXIF caption and alt text describing the subject, lighting, and setting.',
        '3. keywords: 3 to 5 concise lowercase search tags (2 to 3 words each, no hashtags).',
        '4. suggestedLocationName: A short recognizable landmark or place name if clearly visible in the photo, otherwise empty string.',
      ];

      if (locationHint || coordinates) {
        contextLines.push(
          `Pinned map context (use only if visually consistent with the photo): ${[
            locationHint,
            coordinates ? `GPS ${coordinates}` : '',
          ]
            .filter(Boolean)
            .join(' · ')}`
        );
      }

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: imageBase64,
          },
          {
            type: 'text',
            text: contextLines.join('\n'),
          },
        ],
        system_instruction:
          'You are an expert photography archivist writing crisp, factual EXIF titles, captions, and keywords for photographers.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description: 'Concise photo title in Title Case.',
              },
              description: {
                type: 'string',
                description: '1 to 2 sentence EXIF caption and alt text.',
              },
              keywords: {
                type: 'array',
                items: {type: 'string'},
                description: '3 to 5 concise lowercase keywords.',
              },
              suggestedLocationName: {
                type: 'string',
                description: 'Recognizable place name or empty string.',
              },
            },
            required: ['title', 'description', 'keywords', 'suggestedLocationName'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({error: 'Gemini returned an empty response. Please try again.'});
        return;
      }

      const parsed = JSON.parse(rawText) as Partial<PhotoAnalysisResult>;
      const keywords = Array.isArray(parsed.keywords)
        ? parsed.keywords
            .map((k) => String(k).trim().toLowerCase())
            .filter(Boolean)
            .slice(0, 6)
        : [];

      res.json({
        title: typeof parsed.title === 'string' ? parsed.title.trim() : '',
        description: typeof parsed.description === 'string' ? parsed.description.trim() : '',
        keywords,
        suggestedLocationName:
          typeof parsed.suggestedLocationName === 'string'
            ? parsed.suggestedLocationName.trim()
            : '',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(500).json({
          error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('PERMISSION_DENIED') || message.includes('403')) {
        res.status(403).json({
          error: 'Gemini API key permission denied. Please check your key in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('API_KEY_INVALID') || message.includes('400')) {
        res.status(400).json({
          error: 'Invalid Gemini request or API key. Please check Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Gemini API rate limit reached. Please wait a moment and try again.',
        });
        return;
      }
      console.error('Gemini analyze-photo error:', err);
      res.status(500).json({error: 'Failed to analyze photo with Gemini. Please try again.'});
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GeoSnap Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
