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
import { getCartErrorMessage } from '../utils/cartError'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('frontend API service contracts', () => {
  it('turns saved diet conflicts into clear cart messages', () => {
    const message = getCartErrorMessage({
      response: {
        status: 409,
        data: {
          detail:
            "Dish 'Butter Chicken (Large)' is not compatible with your saved veg preference",
        },
      },
    })

    expect(message).toContain("doesn't match your saved vegetarian preference")
    expect(message).toContain('update your dietary preference in Profile')
  })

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
    await cartService.update('item-1', 3)
    expect(api.put).toHaveBeenCalledWith('/api/cart/items/item-1', { quantity: 3 })
    await cartService.remove('item-1')
    expect(api.delete).toHaveBeenCalledWith('/api/cart/items/item-1')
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
      budget_confirmed: true,
    })
    expect(api.post).toHaveBeenCalledWith('/api/orders', {
      confirmation_id: 'confirmation-id',
      confirmed: true,
      budget_confirmed: true,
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

  it('consumes streamed chat text and meta events', async () => {
    const chunks = [
      'event: text\ndata: {"text":"Hello"}\n\n',
      'event: text\ndata: {"text":" from Genie"}\n\n',
      'event: activity\ndata: {"id":"1","tool":"Searching restaurants","status":"completed"}\n\n',
      'event: meta\ndata: {"conversation_id":"C1","confirmation_required":false}\n\n',
      'event: done\ndata: {}\n\n',
    ]
    let index = 0
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      body: {
        getReader() {
          return {
            read: vi.fn(async () => {
              if (index >= chunks.length) return { done: true, value: undefined }
              const value = new TextEncoder().encode(chunks[index])
              index += 1
              return { done: false, value }
            }),
          }
        },
      },
    })
    globalThis.localStorage = {
      getItem: vi.fn(() => 'test-token'),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    }

    const text = []
    const metas = []
    const activities = []
    await chatService.stream(
      { conversation_id: 'C1', message: 'Hello' },
      {
        onText: (chunk) => text.push(chunk),
        onMeta: (meta) => metas.push(meta),
        onActivity: (activity) => activities.push(activity),
      },
    )

    expect(text.join('')).toBe('Hello from Genie')
    expect(metas).toEqual([
      { conversation_id: 'C1', confirmation_required: false },
    ])
    expect(activities).toEqual([
      { id: '1', tool: 'Searching restaurants', status: 'completed' },
    ])
  })

  it('replaces upstream server errors with a retry-friendly chat message', async () => {
    globalThis.localStorage = { getItem: vi.fn(() => 'test-token') }
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: vi.fn().mockResolvedValue({ detail: 'AI service unavailable' }),
    })

    await expect(
      chatService.stream({ conversation_id: null, message: 'Hello' }),
    ).rejects.toThrow('Twiggy Genie is temporarily unavailable. Please try again in a moment.')
  })
})
