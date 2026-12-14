export interface DropboxItem {
  name: string;
  isFolder: boolean;
  type?: string;
  category?: string;
  description?: string;
  size?: string;
}

export interface DropboxInfoResponse {
  success: boolean;
  url: string;
  zipDownloadUrl?: string;
  folderTitle: string;
  description?: string;
  detectedItems?: DropboxItem[];
  hasDetectedItems?: boolean;
  error?: string;
}

export type ViewMode = 'embedded' | 'grid' | 'categories';

export interface VideoLesson {
  id: string;
  number: number;
  title: string;
  module: string;
  url: string;
  description?: string;
  duration?: string;
  thumbnail?: string;
  uploadDate?: string;
}

export interface SupportManualPayload {
  text: string;
  filename: string;
  hours: {
    weekdays: string;
    saturday: string;
    onCallLabel: string;
    onCallPhone: string;
  };
  contacts: {
    whatsapp: string;
    central: string;
    onCall: string;
  };
  productionUrl: string;
  productionHost: string;
  homologationUrl: string;
  homologationHost: string;
}

export interface PortalContentPayload {
  dropbox: {
    url: string;
    zipDownloadUrl: string;
    folderTitle: string;
  };
  vimeoChannelUrl: string;
  videoLessons: VideoLesson[];
  manual: SupportManualPayload;
}

export interface NoteData {
  id: number | null;
  content: string;
  version: number;
  updatedAt: string | null;
  exists: boolean;
}

export interface NoteHistoryEntry {
  id: number;
  content: string;
  version: number;
  createdAt: string;
}
