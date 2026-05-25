# OpenAI Setup Guide

## 1. Get Your API Key

1. Go to https://platform.openai.com/api/keys
2. Sign in with your ChatGPT Pro account
3. Click "Create new secret key"
4. Copy the key (you won't be able to see it again!)

## 2. Server Environment Variables

Add this to `server/.env`:

```
OPENAI_API_KEY=sk-your-key-here
```

## 3. Client Environment Variables (Optional)

Add this to `client/.env.local` if you're using the API URL:

```
REACT_APP_API_URL=http://localhost:8000/api
```

For production, update to your deployed server URL.

## 4. Usage Examples

### Generate Code
```typescript
import { generateCode } from '@/lib/openai'

const result = await generateCode(
  'Create a React component for a todo list',
  'typescript'
)
console.log(result.code)
```

### Generate Documentation
```typescript
import { generateDocumentation } from '@/lib/openai'

const result = await generateDocumentation(
  'const add = (a, b) => a + b',
  'javascript'
)
console.log(result.documentation)
```

## 5. Cost

- `gpt-4o-mini` is the most cost-effective model (cheaper than gpt-3.5)
- Your ChatGPT Pro subscription gives you API credits
- Monitor usage at https://platform.openai.com/account/usage/overview
