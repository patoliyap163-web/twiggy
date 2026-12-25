# Twiggy Genie Frontend

React and Vite frontend for Twiggy Genie.

## Setup

```powershell
npm install
copy .env.example .env
npm run dev
```

Set `VITE_API_BASE_URL` to the FastAPI origin, for example:

```text
VITE_API_BASE_URL=http://localhost:8000
```

Do not place Gemini, MCP, JWT, or backend secret values in frontend environment variables.

## Scripts

- `npm run dev` - start the Vite development server
- `npm run build` - create a production build
- `npm run lint` - run Oxlint
- `npm run preview` - preview the production build
