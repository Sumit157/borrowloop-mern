export default function LoadingSpinner({ label = 'Loading' }) {
  return (
    <div role="status" className="flex items-center gap-2 text-sm text-muted">
      <span className="size-5 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none" />
      {label}
    </div>
  );
}
