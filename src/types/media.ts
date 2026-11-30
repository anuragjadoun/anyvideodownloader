export type PlatformType =
  | 'youtube'
  | 'instagram'
  | 'pinterest'
  | 'x'
  | 'snapchat'
  | 'unknown';

export interface MediaMetadata {
  url: string;
  platform: PlatformType;
  mediaKindLabel: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  mediaId?: string;
}

export interface QualitySelection {
  qualityLabel: string;
  videoQuality: string;
  downloadMode: 'auto' | 'audio';
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  fps: '30fps' | '60fps';
}

export interface ActiveDownload {
  id: string;
  title: string;
  thumbnailUrl: string;
  platform: PlatformType;
  qualityLabel: string;
  sourceUrl: string;
  directStreamUrl?: string;
  directMp4Url?: string;
  downloadHref?: string;
  bridgeUrl?: string;
  filename?: string;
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
  directMp4Url?: string;
  isFavorite?: boolean;
}
