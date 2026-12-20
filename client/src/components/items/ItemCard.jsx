import { Link } from 'react-router-dom';
import Card from '../common/Card.jsx';
import Badge from '../common/Badge.jsx';
import AuthImage from './AuthImage.jsx';

export function priceLabel(pricing) {
  if (pricing.type === 'free') return 'Free';
  return `₹${pricing.amount} / ${pricing.unit}`;
}

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ItemCard({ item, actions = null }) {
  const cover = item.images?.[0];

  return (
    <Card className="flex flex-col gap-3 overflow-hidden p-0">
      <Link to={`/items/${item._id}`} className="block" tabIndex={-1} aria-hidden="true">
        {cover ? (
          <AuthImage itemId={item._id} imageId={cover.id} alt="" className="h-40 w-full object-cover" />
        ) : (
          <div className="flex h-40 w-full items-center justify-center bg-background text-sm text-muted">No photo</div>
        )}
      </Link>

      <div className="flex flex-col gap-2 px-4 pb-4">
        <div className="flex items-start justify-between gap-2">
          <Link to={`/items/${item._id}`} className="font-medium text-text hover:text-primary">
            {item.title}
          </Link>
          <Badge variant={item.pricing.type === 'free' ? 'primary' : 'secondary'}>{priceLabel(item.pricing)}</Badge>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Badge>{item.category}</Badge>
          <Badge>{item.condition}</Badge>
          <Badge variant={item.visibility === 'wider' ? 'secondary' : 'primary'}>
            {item.visibility === 'wider' ? 'Wider' : 'Community'}
          </Badge>
          {item.status && item.status !== 'available' ? <Badge>{item.status}</Badge> : null}
        </div>

        <p className="text-sm text-muted">
          {item.area}, {item.city}
        </p>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-1 pt-1 text-xs text-muted">
          <span>
            {formatDate(item.availability.startDate)} – {formatDate(item.availability.endDate)}
          </span>
          <span>{item.owner?.name}</span>
        </div>

        {actions ? <div className="flex gap-2 pt-2">{actions}</div> : null}
      </div>
    </Card>
  );
}
