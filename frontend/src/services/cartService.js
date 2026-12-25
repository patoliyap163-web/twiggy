import api from './api'

export const cartService = {
  get: () => api.get('/api/cart'),
  add: (dishId, quantity = 1) =>
    api.post('/api/cart/items', { dish_id: dishId, quantity }),
  update: (itemId, quantity) =>
    api.put(`/api/cart/items/${itemId}`, { quantity }),
  remove: (itemId) => api.delete(`/api/cart/items/${itemId}`),
  clear: () => api.delete('/api/cart'),
}
