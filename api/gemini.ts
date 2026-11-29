// Build shim (see anthropic.ts) — keeps this Vercel team's build config happy.
// Nestling's real endpoints are /api/chat, /api/tts, /api/stt.
export default function handler(_req: any, res: any) { res.status(200).json({ ok: true }); }
