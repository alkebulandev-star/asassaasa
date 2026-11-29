// Build shim. This Vercel team's build config expects an `api/anthropic.ts` Serverless
// Function to exist, so the build fails without it. Nestling's real endpoints are
// /api/chat, /api/tts and /api/stt (in this same folder). This file just keeps the
// build happy and reports where the real endpoints are.
export default function handler(_req: any, res: any) {
  res.status(200).json({ ok: true, app: 'Nestling', endpoints: ['/api/chat', '/api/tts', '/api/stt'] });
}
