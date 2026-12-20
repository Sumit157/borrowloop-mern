import Badge from './Badge.jsx';
import Card from './Card.jsx';

// Honest placeholder: every page shows which phase delivers the real feature.
export default function PlaceholderPage({ title, description, phase }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-text">{title}</h1>
      <p className="mt-1 text-sm text-muted">{description}</p>

      <Card className="mt-6 flex flex-col items-start gap-2">
        <Badge variant="primary">Coming in Phase {phase}</Badge>
        <p className="text-sm text-muted">
          This screen is a placeholder. The {title.toLowerCase()} feature is not implemented yet and
          no data is shown here.
        </p>
      </Card>
    </div>
  );
}
