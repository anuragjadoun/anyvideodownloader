export type PlatformType = 'youtube' | 'instagram' | 'pinterest' | 'unknown';

export interface PinterestStreamVariant {
  id: string;
  label: string;
  resolutionLabel: string;
  container: 'MP4';
  url: string;
}

export interface MediaMetadata {
  url: string;
  platform: PlatformType;
  mediaKindLabel: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  mediaId?: string;
  /** Real direct MP4 stream variants resolved client-side (e.g. for Pinterest) */
  streams: PinterestStreamVariant[];
  /** Honest reason when direct browser stream extraction is unavailable */
  extractionNote?: string;
}

export interface ActiveDownload {
  id: string;
  title: string;
  thumbnailUrl: string;
  platform: PlatformType;
  qualityLabel: string;
  sourceUrl: string;
  directStreamUrl?: string;
  progress: number | null; // null when server doesn't send Content-Length
  downloadedMB: number;
  totalMB: number | null;
  status: 'downloading' | 'completed' | 'error';
  statusText: string;
  errorMessage?: string;
}

export interface HistoryEntry {
  id: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  platform: PlatformType;
  qualityLabel: string;
  dateISO: string;
  sourceUrl: string;
  directStreamUrl?: string;
  isFavorite?: boolean;
}

export interface WhatsAppStatusItem {
  id: string;
  name: string;
  kind: 'image' | 'video';
  previewUrl: string;
  size: number;
  lastModified: number;
  file: File;
  saved: boolean;
}
