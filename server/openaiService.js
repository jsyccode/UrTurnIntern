const { OpenAI } = require('openai')

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

async function generateCode(prompt, language = 'javascript') {
  try {
    const message = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `You are an expert code generator. Generate ${language} code based on the user's request. Return only the code without explanation or markdown formatting.`,
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.7,
      max_tokens: 2000,
    })

    return {
      success: true,
      code: message.choices[0].message.content,
      usage: {
        promptTokens: message.usage.prompt_tokens,
        completionTokens: message.usage.completion_tokens,
      },
    }
  } catch (error) {
    return {
      success: false,
      error: error.message,
    }
  }
}

async function generateDocumentation(code, language = 'javascript') {
  try {
    const message = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `You are an expert code documentation writer. Generate clear JSDoc/documentation for the provided ${language} code. Return only the documentation without extra explanation.`,
        },
        {
          role: 'user',
          content: `Generate documentation for this code:\n\n${code}`,
        },
      ],
      temperature: 0.5,
      max_tokens: 1500,
    })

    return {
      success: true,
      documentation: message.choices[0].message.content,
    }
  } catch (error) {
    return {
      success: false,
      error: error.message,
    }
  }
}

module.exports = { generateCode, generateDocumentation }
