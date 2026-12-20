const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

function isConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

async function suggestDescription({ title, keywords }, { signal } = {}) {
  if (!isConfigured()) throw new Error('Gemini is not configured.');

  const response = await fetch(
    `${GEMINI_API_URL}/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{
            text: 'Write a concise, inviting description for a university club event. Use only the title and keywords provided. Return plain text only.',
          }],
        },
        contents: [{
          parts: [{ text: `Event title: ${title}\nOrganizer keywords: ${keywords}` }],
        }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 300 },
      }),
      signal,
    },
  );
  if (!response.ok) throw new Error('Gemini suggestion request failed.');

  const payload = await response.json();
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  return parts.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('');
}

module.exports = { isConfigured, suggestDescription };
