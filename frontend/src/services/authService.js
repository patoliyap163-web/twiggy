import api from './api'

export const authService = {
  signup: (payload) => api.post('/api/auth/signup', payload),
  login: (payload) => api.post('/api/auth/login', payload),
  getProfile: () => api.get('/api/auth/me'),
  updateProfile: (payload) => api.put('/api/auth/me', payload),
}
