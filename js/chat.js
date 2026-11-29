/* Client side of Mama's Help chat. Talks to the server proxy (which holds the key).
   Throws on any failure so the caller can fall back to the offline knowledge base. */
export async function askMama(messages, lang) {
  const r = await fetch('api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages, lang })
  });
  if (!r.ok) { const e = new Error('chat-unavailable-' + r.status); e.status = r.status; throw e; }
  const data = await r.json();
  if (!data || !data.reply) throw new Error('no-reply');
  return data.reply;
}
