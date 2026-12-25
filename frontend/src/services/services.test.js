import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

import api from './api'
import { authService } from './authService'
import { restaurantService } from './restaurantService'
import { cartService } from './cartService'
import { orderService } from './orderService'
import { chatService } from './chatService'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('frontend API service contracts', () => {
  it('uses actual authentication endpoints and payload fields', async () => {
    api.post.mockResolvedValue({ data: { access_token: 'token', user: { id: 'U1' } } })
    await authService.login({ email: 'test@example.com', password: 'password' })
    expect(api.post).toHaveBeenCalledWith('/api/auth/login', {
      email: 'test@example.com',
      password: 'password',
    })
  })

  it('uses restaurant, menu, and cart contract paths', async () => {
    api.get.mockResolvedValue({ data: { items: [] } })
    await restaurantService.list({ city: 'Bengaluru', page_size: 24 })
    expect(api.get).toHaveBeenCalledWith('/api/restaurants', {
      params: { city: 'Bengaluru', page_size: 24 },
    })

    await restaurantService.getMenu('R001', { veg_type: 'veg' })
    expect(api.get).toHaveBeenCalledWith('/api/restaurants/R001/menu', {
      params: { veg_type: 'veg' },
    })

    api.post.mockResolvedValue({ data: { items: [] } })
    await cartService.add('D001', 2)
    expect(api.post).toHaveBeenCalledWith('/api/cart/items', {
      dish_id: 'D001',
      quantity: 2,
    })
  })

  it('uses order preview and confirmation-bearing placement fields', async () => {
    api.post.mockResolvedValue({ data: {} })
    await orderService.preview({ delivery_address: 'Test address' })
    expect(api.post).toHaveBeenCalledWith('/api/orders/preview', {
      delivery_address: 'Test address',
    })

    await orderService.place({
      confirmation_id: 'confirmation-id',
      confirmed: true,
    })
    expect(api.post).toHaveBeenCalledWith('/api/orders', {
      confirmation_id: 'confirmation-id',
      confirmed: true,
    })
  })

  it('uses the chat endpoint with conversation and message fields', async () => {
    api.post.mockResolvedValue({ data: { conversation_id: 'C1', response: 'Hello' } })
    await chatService.send({ conversation_id: 'C1', message: 'Find food' })
    expect(api.post).toHaveBeenCalledWith('/api/chat', {
      conversation_id: 'C1',
      message: 'Find food',
    })
  })
})
