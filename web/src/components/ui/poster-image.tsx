'use client';

import Image from 'next/image';
import { useState } from 'react';

export function PosterImage({
  url,
  alt,
  eager,
}: {
  url: string;
  alt: string;
  eager: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;

  return (
    <Image
      src={url}
      alt={alt}
      fill
      unoptimized
      loading={eager ? 'eager' : 'lazy'}
      className="object-cover"
      onError={() => setFailed(true)}
    />
  );
}
