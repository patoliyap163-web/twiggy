import { Bot, Mic, RotateCcw, Send, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import { chatService } from '../services/chatService'
import { orderService } from '../services/orderService'
import { useCart } from '../context/useCart'
import { useToast } from '../context/useToast'
import { formatISTDateTime } from '../utils/formatTime'

const INITIAL_GREETING = {
  role: 'assistant',
  content: 'Hi, I’m Twiggy Genie. What would you like to eat today?',
}

function formatToolSummary(activity) {
  const args = activity.arguments || {}
  const result = activity.result || {}
  if (activity.status === 'failed' || result.error) {
    return `${activity.tool}: ${result.error || 'failed'}`
  }
  if (activity.status === 'running') {
    const labels = {
      search_restaurants: 'Searching restaurants…',
      get_menu: `Checking menu for ${args.restaurant_id || 'restaurant'}…`,
      add_to_cart: 'Adding item to cart…',
      update_cart_item: 'Updating cart item…',
      remove_cart_item: 'Removing item from cart…',
      clear_cart: 'Clearing cart…',
      view_cart: 'Checking cart…',
      preview_order: 'Preparing order preview…',
      stage_order_preview: 'Adding item and preparing order preview…',
      acknowledge_high_value_order: 'Recording high-value acknowledgment…',
      place_order: 'Placing order…',
      track_order: `Tracking order ${args.order_id ? `#${String(args.order_id).slice(0, 8)}` : ''}…`,
      list_orders: 'Checking your orders…',
      cancel_order: 'Cancelling order…',
      get_usual_orders: 'Checking your usual order…',
    }
    return labels[activity.tool] || `Running ${activity.tool}…`
  }
  switch (activity.tool) {
    case 'search_restaurants': {
      const descriptor = [args.cuisine, args.search].filter(Boolean).join(' ')
      const location = args.city ? ` in ${args.city}` : ''
      const count = result.total ?? result.items?.length
      const suffix = count != null ? ` (${count} found)` : ''
      return `Searched${descriptor ? ` ${descriptor}` : ''} restaurants${location}${suffix}`
    }
    case 'get_menu': {
      const restaurantName = result.restaurant?.name || args.restaurant_id || 'restaurant'
      const count = result.items?.length
      return `Checked menu for ${restaurantName}${count != null ? ` (${count} dishes)` : ''}`
    }
    case 'add_to_cart': {
      const added = result.items?.find((item) => item.dish_id === args.dish_id)
      const label = added?.dish_name || args.dish_id || 'item'
      const qty = args.quantity ?? added?.quantity
      return `Added ${label}${qty ? ` ×${qty}` : ''} to cart`
    }
    case 'update_cart_item': {
      const updated = result.items?.find((item) => item.dish_id === args.dish_id)
      const label = updated?.dish_name || args.dish_id || 'item'
      return `Updated ${label} quantity to ${args.quantity ?? updated?.quantity ?? ''}`.trim()
    }
    case 'remove_cart_item':
      return `Removed ${args.dish_id || 'item'} from cart`
    case 'clear_cart':
      return 'Cleared cart'
    case 'view_cart':
      return result.subtotal != null ? `Checked cart (₹${result.subtotal})` : 'Checked cart'
    case 'preview_order':
      return result.final_total != null
        ? `Prepared order preview (₹${result.final_total})`
        : 'Prepared order preview'
    case 'stage_order_preview': {
      const item = result.items?.[0]
      const name = item?.dish_name || args.dish_id || 'item'
      const quantity = item?.quantity ?? args.quantity ?? 1
      return `Added ${name} ×${quantity} and prepared order preview (₹${result.final_total})`
    }
    case 'acknowledge_high_value_order':
      return 'Recorded high-value order acknowledgment'
    case 'place_order':
      return result.id ? `Placed order #${String(result.id).slice(0, 8)}` : 'Placed order'
    case 'track_order':
      return result.id
        ? `Tracked order #${String(result.id).slice(0, 8)} (${String(result.status || '').replaceAll('_', ' ')})`
        : 'Tracked order'
    case 'list_orders':
      return `Listed orders (${result.total ?? result.orders?.length ?? 0} found)`
    case 'cancel_order':
      return result.id ? `Cancelled order #${String(result.id).slice(0, 8)}` : 'Cancelled order'
    case 'get_usual_orders':
      return result.has_history
        ? `Found usual: ${result.dish_name} from ${result.restaurant_name}`
        : 'No usual order history yet'
    default:
      return activity.tool
  }
}

function ToolActivityPanel({ activities }) {
  const [showRaw, setShowRaw] = useState(false)
  return (
    <details className="mt-3 rounded-2xl bg-white/80 p-3 text-xs text-[#53635b]">
      <summary className="cursor-pointer font-semibold">
        Tool activity ({activities.length})
      </summary>
      <div className="mt-2 space-y-1.5">
        {activities.map((activity) => (
          <div key={activity.id} className="border-t border-[#e7ece8] pt-1.5">
            <p className="flex items-start gap-2">
              <span aria-hidden="true" className="shrink-0">
                {activity.status === 'running' ? '◌' : activity.status === 'failed' ? '!' : '✓'}
              </span>
              <span className="min-w-0 flex-1">{formatToolSummary(activity)}</span>
            </p>
            {showRaw && (
              <div className="mt-1 space-y-1 pl-5">
                {activity.arguments && (
                  <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-[#f5f8f6] p-1.5 text-[10px]">
                    {JSON.stringify(activity.arguments, null, 2)}
                  </pre>
                )}
                {activity.result && (
                  <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-[#f5f8f6] p-1.5 text-[10px]">
                    {JSON.stringify(activity.result, null, 2)}
                  </pre>
                )}
              </div>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setShowRaw((current) => !current)}
          className="mt-1 text-[11px] font-semibold text-forest underline"
        >
          {showRaw ? 'Hide raw JSON' : 'Raw JSON'}
        </button>
      </div>
    </details>
  )
}

function LiveOrderProgress({ initialOrder }) {
  const [order, setOrder] = useState(initialOrder)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!order?.id || ['DELIVERED', 'CANCELLED'].includes(order.status)) {
      return undefined
    }
    const controller = new AbortController()
    orderService.events(order.id, {
      signal: controller.signal,
      onUpdate: (event) => {
        if (event.order) setOrder((current) => ({ ...current, ...event.order }))
      },
    }).catch((requestError) => {
      if (requestError.name !== 'AbortError') setError(requestError.message)
    })
    return () => controller.abort()
  }, [order?.id, order?.status])

  const etaValue = order.eta_remaining_minutes ?? order.eta_minutes

  return (
    <div className="mt-2 rounded-xl bg-sage/60 p-3 text-xs">
      <p className="font-bold">Live order status: {order.status?.replaceAll('_', ' ')}</p>
      {order.status === 'DELIVERED' ? (
        <p className="mt-1 font-semibold text-forest">Delivered</p>
      ) : order.status === 'CANCELLED' ? (
        <p className="mt-1 text-red-700">Cancelled</p>
      ) : etaValue != null ? (
        <p className="mt-1">Estimated delivery: about {etaValue} minutes</p>
      ) : null}
      {order.status_history?.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer font-semibold">Stage history</summary>
          <ul className="mt-1 space-y-1">
            {order.status_history.map((entry, index) => (
              <li key={`${entry.changed_at}-${index}`}>
                {entry.status.replaceAll('_', ' ')} · {formatISTDateTime(entry.changed_at)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p className="mt-1 text-[#718078]">Live updates unavailable; check Orders for current status.</p>}
    </div>
  )
}

export default function Chat() {
  const location = useLocation()
  const [conversationId, setConversationId] = useState(
    () => localStorage.getItem('twiggy_chat_conversation_id'),
  )
  const [messages, setMessages] = useState([INITIAL_GREETING])
  const [input, setInput] = useState(
    location.state?.trackOrderId
      ? `Track order with order id ${location.state.trackOrderId}`
      : location.state?.suggestion || '',
  )
  const [busy, setBusy] = useState(false)
  const [voiceActive, setVoiceActive] = useState(false)
  const [speechEnabled, setSpeechEnabled] = useState(false)
  const voiceAvailable =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  const recognitionRef = useRef(null)
  const assistantTextRef = useRef('')
  const { refreshCart } = useCart()
  const showToast = useToast()

  useEffect(() => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) return undefined
    const recognition = new Recognition()
    recognition.lang = 'en-IN'
    recognition.interimResults = false
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript
      if (transcript) setInput((current) => `${current}${current ? ' ' : ''}${transcript}`)
    }
    recognition.onerror = (event) => {
      setVoiceActive(false)
      if (event.error !== 'aborted' && event.error !== 'no-speech') {
        showToast('Voice input is unavailable. You can still type your request.', 'error')
      }
    }
    recognition.onend = () => setVoiceActive(false)
    recognitionRef.current = recognition
    return () => {
      recognition.abort()
      window.speechSynthesis?.cancel()
    }
  }, [showToast])

  const startNewChat = () => {
    localStorage.removeItem('twiggy_chat_conversation_id')
    setConversationId(null)
    setMessages([INITIAL_GREETING])
    setInput('')
    if (voiceActive) {
      recognitionRef.current?.stop()
      setVoiceActive(false)
    }
    window.speechSynthesis?.cancel()
  }

  const toggleVoice = () => {
    const recognition = recognitionRef.current
    if (!recognition) return
    if (voiceActive) {
      recognition.stop()
      setVoiceActive(false)
      return
    }
    try {
      recognition.start()
      setVoiceActive(true)
    } catch {
      showToast('Voice input could not start. Please try again.', 'error')
    }
  }

  const send = async (event) => {
    event.preventDefault()
    const message = input.trim()
    if (!message || busy) return
    setMessages((items) => [...items, { role: 'user', content: message }])
    setInput('')
    setBusy(true)
    assistantTextRef.current = ''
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
          assistantTextRef.current += text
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
          cartRefreshRequested = Boolean(data.cart || data.order || data.preview)
          if (speechEnabled && assistantTextRef.current) {
            window.speechSynthesis?.cancel()
            const utterance = new SpeechSynthesisUtterance(assistantTextRef.current)
            utterance.lang = 'en-IN'
            window.speechSynthesis?.speak(utterance)
          }
          if (data.cart_action) {
            if (data.cart?.error) {
              showToast(data.cart.error, 'error')
            } else {
              const actionMessages = {
                add_to_cart: 'Items added to your cart.',
                update_cart_item: 'Cart quantity updated.',
                remove_cart_item: 'Item removed from your cart.',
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
              else {
                const existing = updated[existingIndex]
                updated[existingIndex] = {
                  ...existing,
                  ...activity,
                  arguments: activity.arguments ?? existing?.arguments,
                }
              }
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
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-sm font-bold text-orange"><Sparkles className="h-4 w-4" /> AI concierge</p>
          <h1 className="mt-1 text-3xl font-bold">Twiggy Genie</h1>
        </div>
        <button
          type="button"
          onClick={startNewChat}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-full border border-[#d9e1dc] bg-white px-4 py-2 text-sm font-semibold text-forest disabled:opacity-50"
        >
          <RotateCcw className="h-4 w-4" /> New Chat
        </button>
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
                  <ToolActivityPanel activities={message.activities} />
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
                    {message.preview.requires_high_value_confirmation && (
                      <p className="mt-2 rounded-xl bg-orange/10 p-2 font-semibold">
                        {message.preview.high_value_warning || 'This total exceeds the high-value threshold or your saved budget. A separate acknowledgment is required before order approval.'}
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
                    <LiveOrderProgress initialOrder={message.order} />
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
          <div className="flex gap-2 rounded-3xl border border-[#d9e1dc] bg-white p-2">
            <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about restaurants, menus, or your cart..." className="min-w-0 flex-1 px-3 text-sm outline-none" />
            {voiceAvailable && (
              <Button type="button" className={`h-11 w-11 px-0 ${voiceActive ? 'bg-orange' : ''}`} onClick={toggleVoice} aria-label={voiceActive ? 'Stop voice input' : 'Start voice input'}>
                <Mic className="h-4 w-4" />
              </Button>
            )}
            {typeof window !== 'undefined' && window.speechSynthesis && (
              <Button type="button" className="h-11 w-11 px-0" onClick={() => {
                setSpeechEnabled((enabled) => !enabled)
                if (speechEnabled) window.speechSynthesis.cancel()
              }} aria-label={speechEnabled ? 'Disable spoken replies' : 'Enable spoken replies'}>
                {speechEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </Button>
            )}
            <Button type="submit" className="h-11 w-11 px-0" disabled={busy} aria-label="Send message"><Send className="h-4 w-4" /></Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
