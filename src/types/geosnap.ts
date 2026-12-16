export interface GeoCoordinates {
  lat: number;
  lng: number;
}

export interface PhotoAsset {
  id: string;
  name: string;
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: string;
  previewUrl: string;
  /** Present for user-uploaded photos; null for the remote sample until fetched from /api/sample-photo */
  jpegDataUrl: string | null;
  isSample: boolean;
}

export interface AiDetails {
  title: string;
  description: string;
  keywords: string[];
}
