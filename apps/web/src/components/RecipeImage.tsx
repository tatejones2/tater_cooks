import { useState } from 'react';
import { Placeholder } from './Placeholder';

/**
 * A recipe photo with fixed aspect ratio (no layout shift), lazy loading, no referrer leakage to
 * third-party image hosts, and a geometric placeholder when the photo is missing or fails.
 */
export function RecipeImage({
  src,
  seed,
  alt,
  className,
  eager = false,
  sizes,
}: {
  src: string | null;
  seed: string;
  alt: string;
  className?: string;
  eager?: boolean;
  sizes?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <Placeholder seed={seed} className={className} />;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      width={800}
      height={600}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      sizes={sizes}
      onError={() => setFailed(true)}
    />
  );
}
