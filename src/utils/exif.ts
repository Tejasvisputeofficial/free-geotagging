import piexif from 'piexifjs';
import type {GeoCoordinates} from '../types/geosnap';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatCoordinates(coords: GeoCoordinates): string {
  return `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`;
}

export function parseCoordinatesInput(raw: string): GeoCoordinates | null {
  const parts = raw
    .trim()
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (parts.length !== 2) return null;
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return {lat, lng};
}

function encodeUtf16LeBytes(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes.push(code & 0xff, (code >> 8) & 0xff);
  }
  bytes.push(0, 0);
  return bytes;
}

function toAsciiSafe(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, ' ').trim();
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image data'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(blob);
  });
}

export function getImageDimensions(src: string): Promise<{width: number; height: number}> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({width: img.naturalWidth || 0, height: img.naturalHeight || 0});
    };
    img.onerror = () => reject(new Error('Unable to decode image'));
    img.src = src;
  });
}

/**
 * Converts a Blob or File into a JPEG data URL suitable for EXIF insertion,
 * preserving original JPEG bytes when the input is already JPEG.
 */
export async function convertImageBlobToJpegDataUrl(
  blob: Blob
): Promise<{jpegDataUrl: string; width: number; height: number}> {
  const rawDataUrl = await blobToDataUrl(blob);
  const isJpeg =
    blob.type === 'image/jpeg' ||
    blob.type === 'image/jpg' ||
    rawDataUrl.startsWith('data:image/jpeg') ||
    rawDataUrl.startsWith('data:image/jpg');

  const dimensions = await getImageDimensions(rawDataUrl);

  if (isJpeg) {
    const normalized = rawDataUrl.replace(/^data:image\/jpg;/i, 'data:image/jpeg;');
    return {jpegDataUrl: normalized, ...dimensions};
  }

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Unable to render image for JPEG conversion'));
    img.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 1;
  canvas.height = img.naturalHeight || 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);

  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.94);
  return {jpegDataUrl, width: canvas.width, height: canvas.height};
}

/**
 * Extracts GPS coordinates if present in an uploaded JPEG's EXIF data.
 */
export function extractGpsFromJpegDataUrl(jpegDataUrl: string): GeoCoordinates | null {
  try {
    const exifObj = piexif.load(jpegDataUrl);
    const gps = exifObj.GPS;
    if (!gps) return null;

    const latArr = gps[piexif.TagValues.GPSIFD.GPSLatitude] as
      | [[number, number], [number, number], [number, number]]
      | undefined;
    const latRef = gps[piexif.TagValues.GPSIFD.GPSLatitudeRef] as string | undefined;
    const lngArr = gps[piexif.TagValues.GPSIFD.GPSLongitude] as
      | [[number, number], [number, number], [number, number]]
      | undefined;
    const lngRef = gps[piexif.TagValues.GPSIFD.GPSLongitudeRef] as string | undefined;

    if (!latArr || !latRef || !lngArr || !lngRef) return null;

    const lat = piexif.GPSHelper.dmsRationalToDeg(latArr, latRef);
    const lng = piexif.GPSHelper.dmsRationalToDeg(lngArr, lngRef);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat === 0 && lng === 0) return null;
    return {lat, lng};
  } catch {
    return null;
  }
}

export interface ExifWritePayload {
  coordinates: GeoCoordinates;
  title: string;
  description: string;
  keywords: string[];
}

export function writeExifToJpegBlob(jpegDataUrl: string, payload: ExifWritePayload): Blob {
  let exifObj: piexif.ExifDictionary = {};
  try {
    exifObj = piexif.load(jpegDataUrl);
  } catch {
    exifObj = {};
  }

  const zeroth = (exifObj['0th'] ?? {}) as Record<number, unknown>;
  const exifIfd = (exifObj.Exif ?? {}) as Record<number, unknown>;
  const gpsIfd = (exifObj.GPS ?? {}) as Record<number, unknown>;

  const {lat, lng} = payload.coordinates;
  gpsIfd[piexif.TagValues.GPSIFD.GPSVersionID] = [2, 3, 0, 0];
  gpsIfd[piexif.TagValues.GPSIFD.GPSLatitudeRef] = lat < 0 ? 'S' : 'N';
  gpsIfd[piexif.TagValues.GPSIFD.GPSLatitude] = piexif.GPSHelper.degToDmsRational(Math.abs(lat));
  gpsIfd[piexif.TagValues.GPSIFD.GPSLongitudeRef] = lng < 0 ? 'W' : 'E';
  gpsIfd[piexif.TagValues.GPSIFD.GPSLongitude] = piexif.GPSHelper.degToDmsRational(Math.abs(lng));

  const title = payload.title.trim();
  const description = payload.description.trim();
  const keywordsStr = payload.keywords.map((k) => k.trim()).filter(Boolean).join('; ');

  const combinedAsciiCaption = toAsciiSafe(
    [title, description].filter(Boolean).join(' — ')
  );

  if (combinedAsciiCaption) {
    zeroth[piexif.TagValues.ImageIFD.ImageDescription] = combinedAsciiCaption;
  }
  if (title) {
    zeroth[piexif.TagValues.ImageIFD.DocumentName] = toAsciiSafe(title);
    zeroth[piexif.TagValues.ImageIFD.XPTitle] = encodeUtf16LeBytes(title);
  }
  if (description) {
    zeroth[piexif.TagValues.ImageIFD.XPComment] = encodeUtf16LeBytes(description);
  }
  if (keywordsStr) {
    zeroth[piexif.TagValues.ImageIFD.XPKeywords] = encodeUtf16LeBytes(keywordsStr);
  }
  zeroth[piexif.TagValues.ImageIFD.Software] = 'GeoSnap Studio';

  const commentText = toAsciiSafe(
    [
      title ? `Title: ${title}` : '',
      description ? `Caption: ${description}` : '',
      keywordsStr ? `Keywords: ${keywordsStr}` : '',
    ]
      .filter(Boolean)
      .join(' | ')
  );
  if (commentText) {
    exifIfd[piexif.TagValues.ExifIFD.UserComment] = `ASCII\0\0\0${commentText}`;
  }

  exifObj['0th'] = zeroth;
  exifObj.Exif = exifIfd;
  exifObj.GPS = gpsIfd;

  const exifBytes = piexif.dump(exifObj);
  const newJpegDataUrl = piexif.insert(exifBytes, jpegDataUrl);

  const base64 = newJpegDataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], {type: 'image/jpeg'});
}

export function buildGeotaggedFilename(originalName: string): string {
  const stem = originalName.replace(/\.[^.]+$/, '') || 'photo';
  const safeStem = stem.replace(/[^a-zA-Z0-9._-]/g, '-');
  return safeStem.endsWith('-geotagged') ? `${safeStem}.jpg` : `${safeStem}-geotagged.jpg`;
}
