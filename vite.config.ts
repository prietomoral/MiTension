import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'local-gemini-api',
        configureServer(server) {
          server.middlewares.use('/api/gemini', async (req, res) => {
            if (req.method !== 'POST') {
              res.statusCode = 405
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Método no permitido' }))
              return
            }

            let rawBody = ''
            for await (const chunk of req) {
              rawBody += chunk
            }

            try {
              const { contents, generationConfig } = JSON.parse(rawBody)
              const apiKey = env.GEMINI_API_KEY

              if (!apiKey) {
                res.statusCode = 500
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: 'Falta GEMINI_API_KEY en .env.local' }))
                return
              }

              const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-2.5-flash']
              let lastError = ''

              for (const modelName of modelsToTry) {
                const response = await fetch(
                  `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ contents, generationConfig }),
                  }
                )

                if (response.ok) {
                  res.statusCode = 200
                  res.setHeader('Content-Type', 'application/json')
                  res.end(await response.text())
                  return
                }

                lastError = `Error API Gemini (${response.status}): ${await response.text()}`
                if (response.status !== 503 && response.status !== 429) {
                  break
                }
              }

              res.statusCode = 503
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: lastError || 'Error llamando a Gemini en local' }))
            } catch (e: any) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: e?.message || 'Error interno en proxy local' }))
            }
          })
        },
      },
    ],
  }
})