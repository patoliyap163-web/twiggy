import { Bot, Mic, Send, Sparkles, Volume2, VolumeX } from 'lucide-react'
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

  return (
    <div className="mt-2 rounded-xl bg-sage/60 p-3 text-xs">
      <p className="font-bold">Live order status: {order.status?.replaceAll('_', ' ')}</p>
      {order.eta_minutes != null && <p className="mt-1">Estimated delivery: about {order.eta_minutes} minutes</p>}
      {order.status_history?.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer font-semibold">Stage history</summary>
          <ul className="mt-1 space-y-1">
            {order.status_history.map((entry, index) => (
              <li key={`${entry.changed_at}-${index}`}>
                {entry.status.replaceAll('_', ' ')} · {new Date(entry.changed_at).toLocaleString()}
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
  const [messages, setMessages] = useState([
    { role: 'assistant', content: 'Hi, I’m Twiggy Genie. What would you like to eat today?' },
  ])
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
          cartRefreshRequested = Boolean(data.cart || data.order)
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
                  <details className="mt-3 rounded-2xl bg-white/80 p-3 text-xs text-[#53635b]">
                    <summary className="cursor-pointer font-semibold">
                      Tool activity ({message.activities.length})
                    </summary>
                    <div className="mt-2 space-y-2">
                      {message.activities.map((activity) => (
                        <div key={activity.id} className="border-t border-[#e7ece8] pt-2">
                          <p className="flex items-center gap-2">
                            <span aria-hidden="true">
                              {activity.status === 'running' ? '◌' : activity.status === 'failed' ? '!' : '✓'}
                            </span>
                            <span className="font-semibold">{activity.tool}</span>
                            <span className="ml-auto text-[#718078]">
                              {activity.status === 'running' ? 'In progress' : activity.status === 'failed' ? 'Needs attention' : 'Done'}
                            </span>
                          </p>
                          {activity.arguments && <pre className="mt-1 overflow-x-auto whitespace-pre-wrap text-[10px]">{JSON.stringify(activity.arguments, null, 2)}</pre>}
                          {activity.result && <pre className="mt-1 overflow-x-auto whitespace-pre-wrap text-[10px]">{JSON.stringify(activity.result, null, 2)}</pre>}
                        </div>
                      ))}
                    </div>
                  </details>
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
