import api from './api'

export const orderService = {
  preview: (payload = {}) => api.post('/api/orders/preview', payload),
  acknowledgeHighValue: (payload) =>
    api.post('/api/orders/acknowledge-high-value', payload),
  place: (payload = {}) => api.post('/api/orders', payload),
  list: () => api.get('/api/orders'),
  get: (orderId) => api.get(`/api/orders/${orderId}`),
  status: (orderId) => api.get(`/api/orders/${orderId}/status`),
  usual: () => api.get('/api/orders/usual'),
  cancel: (orderId) => api.post(`/api/orders/${orderId}/cancel`),
  events: async (orderId, { onUpdate, signal }) => {
    const token = localStorage.getItem('twiggy_access_token')
    const response = await fetch(
      `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'}/api/orders/${orderId}/events`,
      {
        headers: {
          Accept: 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal,
      },
    )
    if (!response.ok) throw new Error('Unable to connect to live order tracking.')
    if (!response.body) throw new Error('Live order tracking is not supported by this browser.')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const { value, done } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      let separator = buffer.indexOf('\n\n')
      while (separator !== -1) {
        const block = buffer.slice(0, separator)
        buffer = buffer.slice(separator + 2)
        let event = ''
        let data = ''
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim()
          if (line.startsWith('data:')) data += line.slice(5).trim()
        }
        if (event === 'order_status' && data) onUpdate?.(JSON.parse(data))
        separator = buffer.indexOf('\n\n')
      }
    }
  },
}
