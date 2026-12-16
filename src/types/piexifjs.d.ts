declare module 'piexifjs' {
  export interface ExifDictionary {
    '0th'?: Record<number, unknown>;
    Exif?: Record<number, unknown>;
    GPS?: Record<number, unknown>;
    Interop?: Record<number, unknown>;
    '1st'?: Record<number, unknown>;
    thumbnail?: string | null;
  }

  export const TagValues: {
    ImageIFD: Record<string, number>;
    ExifIFD: Record<string, number>;
    GPSIFD: Record<string, number>;
    InteropIFD: Record<string, number>;
  };

  export const GPSHelper: {
    degToDmsRational: (degFloat: number) => [[number, number], [number, number], [number, number]];
    dmsRationalToDeg: (
      dmsArray: [[number, number], [number, number], [number, number]],
      ref: string
    ) => number;
  };

  export function load(jpegDataUrl: string): ExifDictionary;
  export function dump(exifObj: ExifDictionary): string;
  export function insert(exifBytes: string, jpegDataUrl: string): string;
  export function remove(jpegDataUrl: string): string;
}
