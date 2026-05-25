const express = require('express')
const { generateCode, generateDocumentation } = require('../openaiService')

const router = express.Router()

router.post('/generate-code', async (req, res) => {
  try {
    const { prompt, language = 'javascript' } = req.body

    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' })
    }

    const result = await generateCode(prompt, language)

    if (!result.success) {
      return res.status(500).json({ error: result.error })
    }

    res.json(result)
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate code' })
  }
})

router.post('/generate-docs', async (req, res) => {
  try {
    const { code, language = 'javascript' } = req.body

    if (!code) {
      return res.status(400).json({ error: 'Code is required' })
    }

    const result = await generateDocumentation(code, language)

    if (!result.success) {
      return res.status(500).json({ error: result.error })
    }

    res.json(result)
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate documentation' })
  }
})

module.exports = router
