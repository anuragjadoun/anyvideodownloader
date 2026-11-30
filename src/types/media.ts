export type PlatformType = 'youtube' | 'instagram' | 'pinterest' | 'unknown';

export interface ResolvedFormatOption {
  id: string;
  label: string;
  resolution: string;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  kind: 'video' | 'audio';
  fps?: '30fps' | '60fps';
  hasAudio?: boolean;
  bitrateLabel?: string;
  url: string;
}

export interface MediaMetadata {
  url: string;
  platform: PlatformType;
  mediaKindLabel: string;
  title: string;
  author: string;
  durationSeconds: number;
  durationLabel: string;
  thumbnailUrl: string;
  mediaId?: string;
  formats: ResolvedFormatOption[];
  resolvedVia: 'api' | 'pinterest-client';
}

export interface DownloadRequest {
  qualityLabel: string;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  streamUrl: string;
  resolvedVia: 'api' | 'pinterest-client';
}

export interface ActiveDownload {
  id: string;
  title: string;
  thumbnailUrl: string;
  platform: PlatformType;
  qualityLabel: string;
  sourceUrl: string;
  directStreamUrl?: string;
  progress: number | null;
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
