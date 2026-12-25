import { Bot, Send, Sparkles } from 'lucide-react'
import { useState } from 'react'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import { chatService } from '../services/chatService'

export default function Chat() {
  const [conversationId, setConversationId] = useState(null)
  const [messages, setMessages] = useState([
    { role: 'assistant', content: 'Hi, I’m Twiggy Genie. What would you like to eat today?' },
  ])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const send = async (event) => {
    event.preventDefault()
    const message = input.trim()
    if (!message || busy) return
    setMessages((items) => [...items, { role: 'user', content: message }])
    setInput('')
    setBusy(true)
    setError('')
    try {
      const { data } = await chatService.send({
        conversation_id: conversationId,
        message,
      })
      setConversationId(data.conversation_id)
      setMessages((items) => [
        ...items,
        {
          role: 'assistant',
          content: data.response,
          preview: data.preview,
          confirmationRequired: data.confirmation_required,
        },
      ])
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Twiggy Genie could not complete that request.')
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
                <p>{message.content}</p>
                {message.preview && (
                  <div className="mt-3 rounded-2xl bg-white/80 p-3 text-xs text-ink">
                    <p className="font-bold">Preview total: ₹{message.preview.final_total}</p>
                    {message.preview.restaurant && <p className="mt-1">{message.preview.restaurant.name}</p>}
                    {message.confirmationRequired && <p className="mt-2 font-bold text-orange">Confirm this exact preview before placement.</p>}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && <p className="text-sm text-[#718078]">Twiggy Genie is thinking...</p>}
          {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        </div>
        <form onSubmit={send} className="border-t border-[#e7ece8] p-4">
          <div className="flex gap-3 rounded-3xl border border-[#d9e1dc] bg-white p-2">
            <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about restaurants, menus, or your cart..." className="min-w-0 flex-1 px-3 text-sm outline-none" />
            <Button type="submit" className="h-11 w-11 px-0" disabled={busy} aria-label="Send message"><Send className="h-4 w-4" /></Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
