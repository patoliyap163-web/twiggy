import { Bot, Send, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import { chatService } from '../services/chatService'
import { useCart } from '../context/useCart'
import { useToast } from '../context/useToast'

export default function Chat() {
  const location = useLocation()
  const [conversationId, setConversationId] = useState(
    () => localStorage.getItem('twiggy_chat_conversation_id'),
  )
  const [messages, setMessages] = useState([
    { role: 'assistant', content: 'Hi, I’m Twiggy Genie. What would you like to eat today?' },
  ])
  const [input, setInput] = useState(
    location.state?.trackOrderId
      ? `Track order with order id ${location.state.trackOrderId}`
      : '',
  )
  const [busy, setBusy] = useState(false)
  const { refreshCart } = useCart()
  const showToast = useToast()

  const send = async (event) => {
    event.preventDefault()
    const message = input.trim()
    if (!message || busy) return
    setMessages((items) => [...items, { role: 'user', content: message }])
    setInput('')
    setBusy(true)
    let cartRefreshRequested = false
    try {
      setMessages((items) => [
        ...items,
        { role: 'assistant', content: '', streaming: true },
      ])
      await chatService.stream({
        conversation_id: conversationId,
        message,
      }, {
        onText: (text) => {
          setMessages((items) => {
            const next = [...items]
            const last = next[next.length - 1]
            if (last?.streaming) {
              next[next.length - 1] = {
                ...last,
                content: `${last.content}${text}`,
              }
            }
            return next
          })
        },
        onMeta: (data) => {
          setConversationId(data.conversation_id)
          localStorage.setItem(
            'twiggy_chat_conversation_id',
            data.conversation_id,
          )
          setMessages((items) => {
            const next = [...items]
            const last = next[next.length - 1]
            if (last?.streaming) {
              next[next.length - 1] = {
                ...last,
                streaming: false,
                preview: data.preview,
                confirmationRequired: data.confirmation_required,
                order: data.order,
                orders: data.orders,
              }
            }
            return next
          })
          cartRefreshRequested = Boolean(data.cart || data.order)
          if (data.cart_action) {
            if (data.cart?.error) {
              showToast(data.cart.error, 'error')
            } else {
              const actionMessages = {
                add_to_cart: 'Items added to your cart.',
                update_cart_item: 'Cart quantity updated.',
                remove_from_cart: 'Item removed from your cart.',
                clear_cart: 'Your cart is clear.',
              }
              showToast(actionMessages[data.cart_action] || 'Cart updated.')
            }
          }
          if (cartRefreshRequested) refreshCart().catch(() => {})
        },
        onActivity: (activity) => {
          setMessages((items) => {
            const next = [...items]
            const last = next[next.length - 1]
            if (last?.streaming) {
              const activities = last.activities || []
              const existingIndex = activities.findIndex((entry) => entry.id === activity.id)
              const updated = [...activities]
              if (existingIndex === -1) updated.push(activity)
              else updated[existingIndex] = activity
              next[next.length - 1] = { ...last, activities: updated }
            }
            return next
          })
        },
      })
    } catch (requestError) {
      const errorMessage =
        requestError.response?.data?.detail ||
        (requestError instanceof TypeError
          ? 'Twiggy Genie is temporarily unavailable. Please try again in a moment.'
          : requestError.message || 'Twiggy Genie could not complete that request.')
      showToast(errorMessage, 'error')
      setMessages((items) => {
        const next = [...items]
        const last = next[next.length - 1]
        if (last?.streaming) {
          next[next.length - 1] = {
            ...last,
            content: last.content
              ? `${last.content}\n\n${errorMessage}`
              : errorMessage,
            streaming: false,
          }
        }
        return next
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col px-5 py-8 lg:px-8" style={{ minHeight: 'calc(100vh - 5rem)' }}>
      <div className="mb-6">
        <p className="flex items-center gap-2 text-sm font-bold text-orange"><Sparkles className="h-4 w-4" /> AI concierge</p>
        <h1 className="mt-1 text-3xl font-bold">Twiggy Genie</h1>
      </div>
      <Card className="flex min-h-[520px] flex-1 flex-col overflow-hidden">
        <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-7">
          {messages.map((message, index) => (
            <div key={`${message.role}-${index}`} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[82%] rounded-3xl px-5 py-3 text-sm leading-6 ${message.role === 'user' ? 'bg-forest text-white' : 'bg-[#edf3ef] text-ink'}`}>
                {message.role === 'assistant' && <Bot className="mb-2 h-4 w-4 text-forest" />}
                {message.role === 'assistant' ? (
                  <div className="prose prose-sm max-w-none prose-p:my-2 prose-headings:my-3 prose-ul:my-2 prose-li:my-0 prose-a:text-forest prose-strong:text-ink prose-table:text-xs">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {message.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <p>{message.content}</p>
                )}
                {message.activities?.length > 0 && (
                  <div className="mt-3 space-y-1 rounded-2xl bg-white/80 p-3 text-xs text-[#53635b]">
                    {message.activities.map((activity) => (
                      <p key={activity.id} className="flex items-center gap-2">
                        <span aria-hidden="true">
                          {activity.status === 'running' ? '◌' : activity.status === 'failed' ? '!' : '✓'}
                        </span>
                        <span>{activity.tool}</span>
                        <span className="ml-auto text-[#718078]">
                          {activity.status === 'running' ? 'In progress' : activity.status === 'failed' ? 'Needs attention' : 'Done'}
                        </span>
                      </p>
                    ))}
                  </div>
                )}
                {message.preview && (
                  <div className="mt-3 rounded-2xl bg-white/80 p-3 text-xs text-ink">
                    <p className="font-bold">Checkout total: ₹{message.preview.final_total}</p>
                    {message.preview.restaurants?.map((restaurant) => (
                      <div key={restaurant.id || restaurant.restaurant_id} className="mt-2 border-t border-[#e7ece8] pt-2">
                        <p className="font-semibold">{restaurant.name || restaurant.restaurant_name}</p>
                        <ul className="mt-1 space-y-1 text-[#53635b]">
                          {restaurant.items?.map((item) => (
                            <li key={item.dish_id}>{item.quantity} × {item.dish_name} · ₹{item.subtotal}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    {!message.preview.restaurants?.length && message.preview.restaurant && <p className="mt-1">{message.preview.restaurant.name}</p>}
                    {message.preview.budget_confirmation_required && (
                      <p className="mt-2 rounded-xl bg-orange/10 p-2 font-semibold">
                        This total exceeds ₹{message.preview.budget_confirmation_threshold || 2000}. A separate budget acknowledgment is required before order approval.
                      </p>
                    )}
                    {message.confirmationRequired && <p className="mt-2 font-bold text-orange">Review this exact preview before approving placement.</p>}
                  </div>
                )}
                {message.order && message.order.id && message.order.status !== 'CANCELLED' && (
                  <div className="mt-3 flex flex-col gap-2 rounded-2xl bg-white/80 p-3 text-xs text-ink">
                    <p className="font-bold">
                      Order #{message.order.id.slice(0, 8)}
                    </p>
                    <p className="break-all font-mono text-[10px] text-[#718078]">
                      {message.order.id}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setInput(`Track order with order id ${message.order.id}`)
                      }}
                      className="mt-1 rounded-full bg-forest px-3 py-2 text-xs font-bold text-white"
                    >
                      Track this order
                    </button>
                  </div>
                )}
                {message.orders?.orders?.length > 0 && (
                  <div className="mt-3 space-y-2 rounded-2xl bg-white/80 p-3 text-xs text-ink">
                    {message.orders.orders.map((order) =>
                      order?.id && order.status !== 'CANCELLED' ? (
                        <div key={order.id} className="flex items-center justify-between gap-3 border-b border-[#e7ece8] pb-2 last:border-b-0 last:pb-0">
                          <div className="min-w-0">
                            <p className="font-bold">Order #{order.id.slice(0, 8)}</p>
                            <p className="mt-0.5 break-all font-mono text-[10px] text-[#718078]">{order.id}</p>
                            <p className="mt-1 text-[#718078]">{order.status} · ₹{order.final_total}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setInput(`Track order with order id ${order.id}`)
                            }}
                            className="shrink-0 rounded-full bg-forest px-3 py-2 text-xs font-bold text-white"
                          >
                            Track
                          </button>
                        </div>
                      ) : null,
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && <p className="text-sm text-[#718078]">Twiggy Genie is thinking...</p>}
        </div>
        <form data-chat-form onSubmit={send} className="border-t border-[#e7ece8] p-4">
          <div className="flex gap-3 rounded-3xl border border-[#d9e1dc] bg-white p-2">
            <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about restaurants, menus, or your cart..." className="min-w-0 flex-1 px-3 text-sm outline-none" />
            <Button type="submit" className="h-11 w-11 px-0" disabled={busy} aria-label="Send message"><Send className="h-4 w-4" /></Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
