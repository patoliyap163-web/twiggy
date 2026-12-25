import api from './api'

export const chatService = {
  send: (payload) => api.post('/api/chat', payload),
}
