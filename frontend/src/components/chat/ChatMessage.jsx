import { Bot } from 'lucide-react'

export default function ChatMessage({ message }) {
  const isUser = message.role === 'user'
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[82%] rounded-3xl px-5 py-3 text-sm leading-6 ${isUser ? 'bg-forest text-white' : 'bg-[#edf3ef] text-ink'}`}>
        {!isUser && <Bot className="mb-2 h-4 w-4 text-forest" />}
        <p>{message.content}</p>
      </div>
    </div>
  )
}
