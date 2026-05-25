const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

export async function generateCode(prompt: string, language: string = 'javascript') {
  try {
    const response = await fetch(`${API_URL}/ai/generate-code`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt, language }),
    })

    if (!response.ok) {
      throw new Error('Failed to generate code')
    }

    return await response.json()
  } catch (error) {
    console.error('Code generation error:', error)
    throw error
  }
}

export async function generateDocumentation(code: string, language: string = 'javascript') {
  try {
    const response = await fetch(`${API_URL}/ai/generate-docs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code, language }),
    })

    if (!response.ok) {
      throw new Error('Failed to generate documentation')
    }

    return await response.json()
  } catch (error) {
    console.error('Documentation generation error:', error)
    throw error
  }
}
