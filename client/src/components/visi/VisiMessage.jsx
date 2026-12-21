// One conversation bubble. Plain text only — messages are rendered as text
// nodes, never as HTML.
export default function VisiMessage({ message }) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <p
        className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${
          isUser ? 'bg-primary/15 text-text' : 'border border-border bg-background text-text'
        }`}
      >
        {message.text}
      </p>
    </div>
  );
}
