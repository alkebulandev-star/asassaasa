/* Vercel serverless function — Mama's Help AI proxy. Keeps ANTHROPIC_API_KEY server-side.
   Set ANTHROPIC_API_KEY (and optionally NESTLING_MODEL) in Vercel → Settings → Environment Variables.
   Protections: origin check, rate limits (see _guard.js), size and history caps, timeout,
   refusal handling. ALSO set a monthly spend limit on the key in the Claude Console. */
const { guard, readJson, fetchTimeout } = require('./_guard.js');
const { systemFor, cleanMessages, REFUSAL_REPLY, CLAUDE_MODEL } = require('./_prompt.js');

module.exports = async (req, res) => {
  if (!guard(req, res, 'chat')) return;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) { res.status(503).json({ error: 'no-key' }); return; }
  const parsed = await readJson(req, 64000);
  if (parsed.tooBig) { res.status(413).json({ error: 'too-big' }); return; }
  const msgs = cleanMessages(parsed.messages);
  if (!msgs) { res.status(400).json({ error: 'no-messages' }); return; }
  try {
    const r = await fetchTimeout('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 600, system: systemFor(parsed.lang), messages: msgs })
    }, 45000);
    if (!r.ok) { console.error('claude api', r.status); res.status(502).json({ error: 'api' }); return; }
    const data = await r.json();
    if (data.stop_reason === 'refusal') { res.status(200).json({ reply: REFUSAL_REPLY }); return; }
    const reply = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    res.status(200).json({ reply: reply || 'I’m here, Mama. Could you say that again?' });
  } catch (e) { res.status(502).json({ error: 'network' }); }
};
