import React from 'react';
import { Globe } from 'lucide-react';
import { PlatformType } from '../types/media';

interface PlatformIconProps {
  platform: PlatformType;
  className?: string;
}

export const PlatformIcon: React.FC<PlatformIconProps> = ({ platform, className = 'w-5 h-5' }) => {
  if (platform === 'youtube') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
        <path d="M23.498 6.186a2.999 2.999 0 0 0-2.112-2.122C19.522 3.562 12 3.562 12 3.562s-7.522 0-9.386.502A2.999 2.999 0 0 0 .502 6.186C0 8.062 0 12 0 12s0 3.938.502 5.814a2.999 2.999 0 0 0 2.112 2.122c1.864.502 9.386.502 9.386.502s7.522 0 9.386-.502a2.999 2.999 0 0 0 2.112-2.122C24 15.938 24 12 24 12s0-3.938-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z" />
      </svg>
    );
  }

  if (platform === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
      </svg>
    );
  }

  if (platform === 'pinterest') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
        <path d="M12.017 2C6.486 2 2 6.486 2 12.017c0 4.242 2.642 7.866 6.373 9.317-.088-.792-.167-2.008.035-2.872.182-.781 1.174-4.977 1.174-4.977s-.3-.599-.3-1.485c0-1.391.806-2.43 1.81-2.43.854 0 1.266.641 1.266 1.409 0 .858-.546 2.142-.828 3.332-.236.996.5 1.808 1.482 1.808 1.779 0 3.146-1.876 3.146-4.583 0-2.396-1.722-4.072-4.181-4.072-2.848 0-4.52 2.136-4.52 4.343 0 .86.331 1.783.745 2.285a.3.3 0 0 1 .069.288c-.076.316-.244.996-.278 1.135-.044.183-.146.222-.336.134-1.253-.583-2.036-2.415-2.036-3.887 0-3.165 2.3-6.071 6.631-6.071 3.481 0 6.187 2.481 6.187 5.796 0 3.458-2.18 6.242-5.207 6.242-1.017 0-1.973-.528-2.301-1.153l-.626 2.385c-.227.873-.84 1.967-1.25 2.633.941.291 1.94.448 2.976.448C17.53 22 22 17.514 22 12.017 22 6.486 17.514 2 12.017 2Z" />
      </svg>
    );
  }

  return <Globe className={className} aria-hidden="true" />;
};

export function getPlatformAccentClass(platform: PlatformType): string {
  switch (platform) {
    case 'youtube':
      return 'text-red-600 dark:text-red-400';
    case 'instagram':
      return 'text-rose-600 dark:text-rose-400';
    case 'pinterest':
      return 'text-red-700 dark:text-red-400';
    default:
      return 'text-zinc-600 dark:text-zinc-400';
  }
}
