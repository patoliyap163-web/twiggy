import api from './api'

export const chatService = {
  send: (payload) => api.post('/api/chat', payload),
  stream: async (payload, handlers = {}) => {
    const token = localStorage.getItem('twiggy_access_token')
    let response
    try {
      response = await fetch(
        `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'}/api/chat/stream`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        },
      )
    } catch {
      throw new Error('Twiggy Genie is temporarily unavailable. Please try again in a moment.')
    }
    if (!response.ok) {
      if (response.status === 429) {
        throw new Error('Twiggy Genie is busy right now. Please try again in a little while.')
      }
      if (response.status >= 500) {
        throw new Error('Twiggy Genie is temporarily unavailable. Please try again in a moment.')
      }
      let detail = 'Twiggy Genie could not complete that request.'
      try {
        const body = await response.json()
        detail = body.detail || detail
      } catch {
        // Keep the default error message.
      }
      throw new Error(detail)
    }
    if (!response.body) throw new Error('Streaming is not supported by this browser.')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let separator = buffer.indexOf('\n\n')
      while (separator !== -1) {
        const block = buffer.slice(0, separator)
        buffer = buffer.slice(separator + 2)
        let event = 'message'
        let data = ''
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim()
          if (line.startsWith('data:')) data += line.slice(5).trim()
        }
        if (event === 'done') {
          handlers.onDone?.()
          return
        }
        if (data) {
          try {
            const parsed = JSON.parse(data)
            if (event === 'text') handlers.onText?.(parsed.text || '')
            if (event === 'meta') handlers.onMeta?.(parsed)
            if (event === 'activity') handlers.onActivity?.(parsed)
            if (event === 'tool_call') {
              handlers.onActivity?.({
                id: parsed.id,
                tool: parsed.name,
                status: 'running',
                arguments: parsed.arguments,
              })
            }
            if (event === 'tool_result') {
              handlers.onActivity?.({
                id: parsed.id,
                tool: parsed.name,
                status: parsed.result?.error ? 'failed' : 'done',
                result: parsed.result,
              })
            }
          } catch {
            handlers.onError?.('The response stream contained invalid data.')
          }
        }
        separator = buffer.indexOf('\n\n')
      }
    }
    handlers.onDone?.()
  },
}
