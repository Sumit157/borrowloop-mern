import { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import api from '../../services/api.js';

// Module-level cache: repeated renders and revisits never refetch, and object
// URLs are never revoked during the session (bounded: 5 images per viewed item).
const urlCache = new Map();

// Images sit behind auth + visibility checks, so they are fetched with the
// Bearer token and rendered from a blob instead of a plain <img src>.
export default function AuthImage({ itemId, imageId, alt, className = '' }) {
  const cacheKey = `${itemId}/${imageId}`;
  const [url, setUrl] = useState(() => urlCache.get(cacheKey) || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (url || failed) return undefined;
    let cancelled = false;

    api
      .get(`/items/${itemId}/images/${imageId}`, { responseType: 'blob' })
      .then(({ data }) => {
        const objectUrl = URL.createObjectURL(data);
        urlCache.set(cacheKey, objectUrl);
        if (!cancelled) setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [itemId, imageId, cacheKey, url, failed]);

  if (failed || !url) {
    return (
      <div className={`flex items-center justify-center bg-background text-muted ${className}`} role="img" alt={alt}>
        <ImageIcon className="size-6" aria-hidden="true" />
      </div>
    );
  }

  return <img src={url} alt={alt} className={className} loading="lazy" />;
}
