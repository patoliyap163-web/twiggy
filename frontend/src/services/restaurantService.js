import api from './api'

export const restaurantService = {
  list: (params = {}) => api.get('/api/restaurants', { params }),
  get: (restaurantId) => api.get(`/api/restaurants/${restaurantId}`),
  getMenu: (restaurantId, params = {}) =>
    api.get(`/api/restaurants/${restaurantId}/menu`, { params }),
  getDish: (restaurantId, dishId) =>
    api.get(`/api/restaurants/${restaurantId}/menu/${dishId}`),
}
