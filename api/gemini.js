export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: { message: 'Method not allowed' } });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: {
        message:
          'API Key belum diisi. Silakan klik tombol "API Key" di aplikasi untuk memasukkan kunci Google AI Studio pribadi Anda.'
      }
    });
  }

  try {
    const { model, payload } = req.body || {};
    const allowedModels = ['gemini-3-flash-preview', 'gemini-3.1-flash-image'];
    if (!allowedModels.includes(model)) {
      return res.status(400).json({ error: { message: 'Model tidak diizinkan.' } });
    }

    const googleRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(payload)
      }
    );

    const data = await googleRes.json();
    return res.status(googleRes.status).json(data);
  } catch (error) {
    return res.status(500).json({ error: { message: error.message } });
  }
}
