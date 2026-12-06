export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Falta configurar GEMINI_API_KEY en Vercel' });
  }

  try {
    const { contents, generationConfig } = req.body || {};
    const modelsToTry = ['gemini-2.5-flash', 'gemini-3.5-flash-lite'];
    let lastError = '';
    let lastStatus = 500;

    for (const modelName of modelsToTry) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents, generationConfig }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        return res.status(200).json(data);
      }

      lastStatus = response.status;
      lastError = `Error API Gemini (${response.status}): ${await response.text()}`;

      // Continúa al siguiente modelo si hay saturación (429/503) o si el modelo no existe (404)
      if (response.status !== 503 && response.status !== 429 && response.status !== 404) {
        return res.status(response.status).json({ error: lastError });
      }
    }

    return res.status(lastStatus).json({ error: lastError || 'Modelos de IA no disponibles temporalmente' });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Error interno en /api/gemini' });
  }
}