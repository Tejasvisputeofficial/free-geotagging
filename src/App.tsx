import {useCallback, useEffect, useState} from 'react';
import {APIProvider} from '@vis.gl/react-google-maps';
import type {AiDetails, GeoCoordinates, PhotoAsset} from './types/geosnap';
import {PhotoCard} from './components/PhotoCard';
import {AiDetailsCard} from './components/AiDetailsCard';
import {LocationMapCard} from './components/LocationMapCard';
import {
  buildGeotaggedFilename,
  convertImageBlobToJpegDataUrl,
  extractGpsFromJpegDataUrl,
  formatCoordinates,
  writeExifToJpegBlob,
} from './utils/exif';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

const SAMPLE_PHOTO_URL =
  'https://lh3.googleusercontent.com/aida/ALJJyrBkLSp4lhvSve0iczV-X4zouDsYY-oanXHK_bRDtC8EpFVDGcXYiosb65tPwHSyEYn1rKwgyzjrsh-_X4rHLfIui2phSi_rbqnKY78h6siESq-rr0_ndUfzX-TUirSGrI-osuvuYdAQBX91zG3nX5hOFmfiy4YFVZgH0Nb-ots5iS4FUla6UsfytiDmwZPk9h5WjVI2upaw_bkEZWOx2dc0oj0l8T_I-V_tUQKB-TjV25zCGywL2tgZi6kAb56T';

const DEFAULT_PHOTO: PhotoAsset = {
  id: 'sample-big-sur',
  name: 'big-sur-overlook.jpg',
  sizeBytes: 3400000,
  width: 4032,
  height: 3024,
  mimeType: 'image/jpeg',
  previewUrl: SAMPLE_PHOTO_URL,
  jpegDataUrl: null,
  isSample: true,
};

const DEFAULT_COORDINATES: GeoCoordinates = {
  lat: 36.2704,
  lng: -121.8081,
};

const DEFAULT_PIN_LABEL = 'Big Sur Overlook';

const DEFAULT_AI_DETAILS: AiDetails = {
  title: 'Big Sur Coastal Trailhead Overlook at Golden Hour',
  description:
    'Sunlit coastal overlook along Highway 1 in Big Sur, California, where rugged sea cliffs meet turquoise Pacific waves.',
  keywords: ['big sur coast', 'california trailhead', 'pacific overlook'],
};

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export default function App() {
  const [photo, setPhoto] = useState<PhotoAsset>(DEFAULT_PHOTO);
  const [coordinates, setCoordinates] =
    useState<GeoCoordinates>(DEFAULT_COORDINATES);
  const [pinLabel, setPinLabel] = useState<string>(DEFAULT_PIN_LABEL);
  const [aiDetails, setAiDetails] = useState<AiDetails>(DEFAULT_AI_DETAILS);

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () =>
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const ensureSampleJpegDataUrl = useCallback(async (): Promise<string> => {
    if (photo.jpegDataUrl) return photo.jpegDataUrl;
    const response = await fetch('/api/sample-photo');
    if (!response.ok) {
      throw new Error('Unable to load sample photo bytes for processing.');
    }
    const blob = await response.blob();
    const {jpegDataUrl} = await convertImageBlobToJpegDataUrl(blob);
    setPhoto((prev) => (prev.id === photo.id ? {...prev, jpegDataUrl} : prev));
    return jpegDataUrl;
  }, [photo.id, photo.jpegDataUrl]);

  const handleSelectFile = useCallback(async (file: File) => {
    setUploadError(null);
    setExportStatus(null);
    setAnalyzeError(null);

    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('File exceeds 25 MB limit. Please select a smaller photo.');
      return;
    }

    try {
      const {jpegDataUrl, width, height} =
        await convertImageBlobToJpegDataUrl(file);
      const existingGps = extractGpsFromJpegDataUrl(jpegDataUrl);

      setPhoto({
        id: `upload-${Date.now()}`,
        name: file.name,
        sizeBytes: file.size,
        width,
        height,
        mimeType: 'image/jpeg',
        previewUrl: jpegDataUrl,
        jpegDataUrl,
        isSample: false,
      });

      if (existingGps) {
        setCoordinates(existingGps);
        setPinLabel('Photo EXIF GPS');
      }
    } catch {
      setUploadError(
        'Could not decode that image format. Please choose a JPG, PNG, or WebP photo.'
      );
    }
  }, []);

  const handleChangeCoordinates = useCallback(
    (next: GeoCoordinates, label?: string) => {
      setCoordinates(next);
      if (label) {
        setPinLabel(label);
      }
      setExportStatus(null);
    },
    []
  );

  const handleGenerateWithGemini = useCallback(async () => {
    setIsAnalyzing(true);
    setAnalyzeError(null);
    setExportStatus(null);

    try {
      const jpegDataUrl = await ensureSampleJpegDataUrl();
      const base64 = jpegDataUrl.split(',')[1] || '';

      const res = await fetch('/api/gemini/analyze-photo', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: 'image/jpeg',
          locationHint: pinLabel,
          coordinates: formatCoordinates(coordinates),
        }),
      });

      const data = (await res.json()) as Partial<AiDetails> & {
        suggestedLocationName?: string;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Gemini analysis failed.');
      }

      setAiDetails({
        title: data.title || aiDetails.title,
        description: data.description || aiDetails.description,
        keywords:
          Array.isArray(data.keywords) && data.keywords.length > 0
            ? data.keywords
            : aiDetails.keywords,
      });

      if (data.suggestedLocationName && pinLabel === DEFAULT_PIN_LABEL) {
        setPinLabel(data.suggestedLocationName);
      }
    } catch (err: unknown) {
      setAnalyzeError(
        err instanceof Error
          ? err.message
          : 'Unable to reach Gemini right now. Please try again.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  }, [ensureSampleJpegDataUrl, pinLabel, coordinates, aiDetails]);

  const handleDownloadGeotaggedJpg = useCallback(async () => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      const jpegDataUrl = await ensureSampleJpegDataUrl();
      const geotaggedBlob = writeExifToJpegBlob(jpegDataUrl, {
        coordinates,
        title: aiDetails.title,
        description: aiDetails.description,
        keywords: aiDetails.keywords,
      });

      const downloadName = buildGeotaggedFilename(photo.name);
      const url = URL.createObjectURL(geotaggedBlob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = downloadName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setExportStatus(`Exported ${downloadName} with embedded GPS & EXIF tags`);
    } catch (err: unknown) {
      setExportStatus(
        err instanceof Error
          ? err.message
          : 'Export failed. Please try again.'
      );
    } finally {
      setIsExporting(false);
    }
  }, [ensureSampleJpegDataUrl, coordinates, aiDetails, photo.name]);

  const handleStartOver = () => {
    setPhoto(DEFAULT_PHOTO);
    setCoordinates(DEFAULT_COORDINATES);
    setPinLabel(DEFAULT_PIN_LABEL);
    setAiDetails(DEFAULT_AI_DETAILS);
    setUploadError(null);
    setAnalyzeError(null);
    setExportStatus(null);
  };

  const populatedFieldCount = [
    aiDetails.title.trim(),
    aiDetails.description.trim(),
    aiDetails.keywords.length > 0 ? 'keywords' : '',
  ].filter(Boolean).length;

  const formattedCoords = formatCoordinates(coordinates);

  const workspace = (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Minimal Header */}
      <header className="bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin py-gutter-md lg:py-gutter-lg flex items-center justify-between gap-gutter-md lg:gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm lg:gap-gutter-md min-w-0">
            <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span
                className="material-symbols-outlined text-title-md lg:text-headline-sm"
                aria-hidden="true"
              >
                pin_drop
              </span>
            </div>
            <div className="min-w-0">
              <h1 className="font-headline text-headline-lg-mobile lg:text-headline-md text-light-on-surface truncate">
                GeoSnap Studio
              </h1>
              <p className="hidden lg:block font-body text-body-sm text-light-on-surface-variant">
                Geotag photos and write EXIF details with Gemini
              </p>
            </div>
          </div>

          <div className="flex items-center gap-gutter-md shrink-0">
            <div className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-primary-container text-light-on-primary-container shrink-0 whitespace-nowrap">
              <span
                className="material-symbols-outlined text-body-md"
                aria-hidden="true"
              >
                check_circle
              </span>
              <span className="font-label text-label-sm">GPS Ready</span>
            </div>

            <button
              type="button"
              onClick={handleStartOver}
              className="hidden lg:inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change whitespace-nowrap"
            >
              <span className="font-label text-label-lg">Start Over</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main 3-Step Inline Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg lg:px-page-margin py-gutter-lg pb-28 lg:pb-section lg:py-section flex flex-col gap-gutter-lg lg:gap-section">
        <div className="contents lg:grid lg:grid-cols-12 lg:gap-section lg:items-stretch">
          <PhotoCard
            photo={photo}
            onSelectFile={handleSelectFile}
            uploadError={uploadError}
          />
          <AiDetailsCard
            details={aiDetails}
            onChange={(next) => {
              setAiDetails(next);
              setExportStatus(null);
            }}
            onGenerateWithGemini={() => void handleGenerateWithGemini()}
            isAnalyzing={isAnalyzing}
            analyzeError={analyzeError}
          />
        </div>

        <LocationMapCard
          coordinates={coordinates}
          pinLabel={pinLabel}
          onChangeCoordinates={handleChangeCoordinates}
          hasMapsKey={Boolean(MAPS_API_KEY)}
        />
      </main>

      {/* Bottom Export Bar (Sticky on Mobile, Grounded Footer on Desktop) */}
      <footer className="fixed bottom-0 left-0 right-0 z-20 lg:static bg-light-surface-container-lowest border-t border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin py-gutter-md lg:py-gutter-lg flex flex-wrap items-center justify-between gap-gutter-lg">
          <div className="hidden lg:flex items-center gap-gutter-md">
            <span
              className="material-symbols-outlined text-title-md text-light-primary"
              aria-hidden="true"
            >
              verified
            </span>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {exportStatus ? (
                <span className="text-light-primary font-semibold">
                  {exportStatus}
                </span>
              ) : (
                <>
                  Ready to write GPS (
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {formattedCoords}
                  </span>
                  ) and {populatedFieldCount}{' '}
                  {populatedFieldCount === 1 ? 'AI field' : 'AI fields'} into{' '}
                  <span className="font-mono text-mono-sm text-light-on-surface">
                    {photo.name}
                  </span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleDownloadGeotaggedJpg()}
            disabled={isExporting}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 active:scale-95 transition-colors duration-state-change ease-state-change whitespace-nowrap"
          >
            <span
              className={`material-symbols-outlined text-title-md ${
                isExporting ? 'animate-spin' : ''
              }`}
              aria-hidden="true"
            >
              {isExporting ? 'progress_activity' : 'download'}
            </span>
            <span className="font-label text-label-lg">
              {isExporting
                ? 'Writing EXIF...'
                : exportStatus
                  ? 'Downloaded Geotagged JPG'
                  : 'Download Geotagged JPG'}
            </span>
          </button>
        </div>
      </footer>
    </div>
  );

  if (!MAPS_API_KEY) {
    return workspace;
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      language="en"
      region="US"
      libraries={['marker', 'places']}
    >
      {workspace}
    </APIProvider>
  );
}
