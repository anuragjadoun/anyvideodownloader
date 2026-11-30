import React, { useState } from 'react';
import { PlatformType } from '../types/media';
import { PlatformIcon } from './PlatformIcon';

interface MediaThumbnailProps {
  src?: string;
  alt: string;
  platform: PlatformType;
  className?: string;
  iconSize?: string;
}

export const MediaThumbnail: React.FC<MediaThumbnailProps> = ({
  src,
  alt,
  platform,
  className = 'w-20 h-14 rounded-xl',
  iconSize = 'w-6 h-6',
}) => {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        className={`${className} relative overflow-hidden flex items-center justify-center bg-gradient-to-br from-red-50 via-red-100/70 to-rose-100 dark:from-red-950/60 dark:via-zinc-900 dark:to-rose-950/40 border border-red-200/70 dark:border-red-900/40 shrink-0`}
        aria-label={alt}
      >
        <PlatformIcon
          platform={platform}
          className={`${iconSize} text-red-600 dark:text-red-400`}
        />
      </div>
    );
  }

  return (
    <div className={`${className} relative overflow-hidden bg-zinc-100 dark:bg-zinc-800 shrink-0`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
};
