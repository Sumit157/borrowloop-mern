export default function Card({ className = '', ...props }) {
  return (
    <div
      className={`rounded-xl border border-border bg-surface p-4 shadow-sm ${className}`}
      {...props}
    />
  );
}
