const variants = {
  primary: 'bg-primary text-white hover:bg-primary/90',
  secondary: 'border border-border bg-surface text-text hover:border-primary/50',
  ghost: 'text-muted hover:bg-surface hover:text-text',
};

export default function Button({ variant = 'primary', className = '', type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
