import api from './api'

export const orderService = {
  preview: (payload = {}) => api.post('/api/orders/preview', payload),
  place: (payload = {}) => api.post('/api/orders', payload),
  list: () => api.get('/api/orders'),
  get: (orderId) => api.get(`/api/orders/${orderId}`),
  status: (orderId) => api.get(`/api/orders/${orderId}/status`),
  cancel: (orderId) => api.post(`/api/orders/${orderId}/cancel`),
}
