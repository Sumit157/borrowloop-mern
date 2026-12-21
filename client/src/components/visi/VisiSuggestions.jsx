// Quick-reply chips under the transcript: one tap sends the suggested text.
export default function VisiSuggestions({ suggestions, onPick, disabled = false }) {
  if (!suggestions?.length) return null;

  return (
    <div className="flex flex-wrap gap-2 border-t border-border px-4 pt-3" aria-label="Suggested questions">
      {suggestions.map((suggestion) => (
        <button
          key={suggestion}
          type="button"
          disabled={disabled}
          onClick={() => onPick(suggestion)}
          className="rounded-full border border-border bg-background px-3 py-1.5 text-xs text-muted transition-colors hover:border-primary/50 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {suggestion}
        </button>
      ))}
    </div>
  );
}
