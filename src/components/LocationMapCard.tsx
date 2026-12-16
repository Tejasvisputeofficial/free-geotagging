import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import type {GeoCoordinates} from '../types/geosnap';
import {useAutocompleteSuggestions} from '../hooks/useAutocompleteSuggestions';
import {formatCoordinates, parseCoordinatesInput} from '../utils/exif';

interface LocationMapCardProps {
  coordinates: GeoCoordinates;
  pinLabel: string;
  onChangeCoordinates: (coords: GeoCoordinates, label?: string) => void;
  hasMapsKey: boolean;
}

const FALLBACK_MAP_TILE_URL =
  'https://lh3.googleusercontent.com/aida/ALJJyrD9lqT8s5LfTQri5AftxTjJqDJfvnUo8FjKEDlz-MWQ-4H32Kam3W2wI0Fb8BbabLrFv6Q6Hh2gWJp35JSa44p0M_ZpAg0zizYDqzvECOdIzmgM8zFBeu7Nluov1LDBMgWiQTyA63cE7E17IIMfyD9zQzvtCeFpzBuhNt7_bbEtyF1x-WuKV9f-YVtDzkZWbBl40CSY09ze_AsnQw0RtT9oWMrniZCYfXTCXFR2_RkmmlbBcpDXQZadrLX9';

export const LocationMapCard: React.FC<LocationMapCardProps> = ({
  coordinates,
  pinLabel,
  onChangeCoordinates,
  hasMapsKey,
}) => {
  if (!hasMapsKey) {
    return (
      <FallbackLocationMapCard
        coordinates={coordinates}
        pinLabel={pinLabel}
        onChangeCoordinates={onChangeCoordinates}
      />
    );
  }

  return (
    <GoogleLocationMapCard
      coordinates={coordinates}
      pinLabel={pinLabel}
      onChangeCoordinates={onChangeCoordinates}
    />
  );
};

interface InnerCardProps {
  coordinates: GeoCoordinates;
  pinLabel: string;
  onChangeCoordinates: (coords: GeoCoordinates, label?: string) => void;
}

const GoogleLocationMapCard: React.FC<InnerCardProps> = ({
  coordinates,
  pinLabel,
  onChangeCoordinates,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const apiStatus = useApiLoadingStatus();

  const [coordsInput, setCoordsInput] = useState(() =>
    formatCoordinates(coordinates)
  );
  const [coordsError, setCoordsError] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const desktopSearchRef = useRef<HTMLDivElement | null>(null);
  const mobileSearchRef = useRef<HTMLDivElement | null>(null);

  const {
    suggestions,
    isLoading: suggestionsLoading,
    error: autocompleteError,
    retry: retryAutocomplete,
    resetSession,
  } = useAutocompleteSuggestions(searchQuery);

  useEffect(() => {
    setCoordsInput(formatCoordinates(coordinates));
    setCoordsError(false);
  }, [coordinates]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const inDesktop = desktopSearchRef.current?.contains(target);
      const inMobile = mobileSearchRef.current?.contains(target);
      if (!inDesktop && !inMobile) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const applySelectedPlace = useCallback(
    (place: google.maps.places.Place) => {
      const loc = place.location;
      if (!loc) return;
      const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
      const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
      const label =
        place.displayName ||
        place.formattedAddress?.split(',')[0] ||
        'Selected Place';
      onChangeCoordinates({lat, lng}, label);
      if (map) {
        if (place.viewport) {
          map.fitBounds(place.viewport);
        } else {
          map.panTo({lat, lng});
          map.setZoom(14);
        }
      }
      setSearchMessage(null);
      setDropdownOpen(false);
    },
    [map, onChangeCoordinates]
  );

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      setSearchBusy(true);
      setSearchMessage(null);
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
        });
        setSearchQuery(
          place.displayName || suggestion.placePrediction.text.text || ''
        );
        resetSession();
        applySelectedPlace(place);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchMessage('Unable to load place details. Please try again.');
      } finally {
        setSearchBusy(false);
      }
    },
    [placesLib, resetSession, applySelectedPlace]
  );

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    const parsedCoords = parseCoordinatesInput(trimmed);
    if (parsedCoords) {
      onChangeCoordinates(parsedCoords, 'Custom Pin');
      if (map) {
        map.panTo(parsedCoords);
        map.setZoom(13);
      }
      setDropdownOpen(false);
      return;
    }

    if (suggestions.length > 0) {
      await handleSelectSuggestion(suggestions[0]);
      return;
    }

    if (!placesLib) return;
    setSearchBusy(true);
    setSearchMessage(null);
    try {
      const {places} = await placesLib.Place.searchByText({
        textQuery: trimmed,
        fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
        maxResultCount: 1,
      });
      if (places && places.length > 0) {
        applySelectedPlace(places[0]);
      } else {
        setSearchMessage('No matching location found.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('429') ||
        msg.includes('OVER_QUERY_LIMIT')
      ) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchMessage('Place search unavailable. Click the map to drop a pin.');
    } finally {
      setSearchBusy(false);
    }
  };

  const commitCoordinatesInput = () => {
    const parsed = parseCoordinatesInput(coordsInput);
    if (!parsed) {
      setCoordsError(true);
      return;
    }
    setCoordsError(false);
    onChangeCoordinates(parsed, 'Custom Coordinates');
    if (map) {
      map.panTo(parsed);
    }
  };

  const handleCenterOnPin = () => {
    if (map) {
      map.panTo(coordinates);
      if ((map.getZoom() ?? 0) < 12) {
        map.setZoom(12);
      }
    }
  };

  const handleZoomIn = () => {
    if (map) {
      const current = map.getZoom() ?? 12;
      map.setZoom(Math.min(20, current + 1));
    }
  };

  const handleZoomOut = () => {
    if (map) {
      const current = map.getZoom() ?? 12;
      map.setZoom(Math.max(2, current - 1));
    }
  };

  const useFallbackTile =
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE;

  const [fallbackPinPos, setFallbackPinPos] = useState({xPct: 52, yPct: 54});
  const handleFallbackMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(
      8,
      Math.min(92, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const yPct = Math.max(
      20,
      Math.min(90, ((e.clientY - rect.top) / rect.height) * 100)
    );
    setFallbackPinPos({xPct, yPct});
    const lat = Number((36.2704 + (54 - yPct) * 0.004).toFixed(4));
    const lng = Number((-121.8081 + (xPct - 52) * 0.005).toFixed(4));
    onChangeCoordinates({lat, lng}, 'Big Sur Coast');
  };

  const renderSearchBar = (variant: 'desktop' | 'mobile') => (
    <div
      ref={variant === 'desktop' ? desktopSearchRef : mobileSearchRef}
      className="relative w-full"
    >
      <form
        role="search"
        onSubmit={(e) => void handleSearchSubmit(e)}
        className={`flex items-center w-full border rounded-full pl-gutter-lg pr-gutter-xs py-gutter-xs focus-within:border-light-primary focus-within:ring-1 focus-within:ring-light-primary ${
          variant === 'desktop'
            ? 'bg-light-surface-container-lowest border-light-outline-variant shadow-md'
            : 'bg-light-surface-container-low border-light-outline-variant'
        }`}
      >
        <input
          type="search"
          aria-label="Search place or address"
          value={searchQuery}
          onFocus={() => setDropdownOpen(true)}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setDropdownOpen(true);
            setSearchMessage(null);
          }}
          placeholder={
            variant === 'desktop'
              ? 'Big Sur, CA — search place or address...'
              : 'Big Sur, CA...'
          }
          className="w-full border-0 bg-transparent font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none p-0"
        />
        <button
          type="submit"
          aria-label="Search location"
          disabled={searchBusy}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change ease-state-change shrink-0"
        >
          <span
            className={`material-symbols-outlined text-title-md ${
              searchBusy ? 'animate-spin' : ''
            }`}
            aria-hidden="true"
          >
            {searchBusy ? 'progress_activity' : 'search'}
          </span>
        </button>
      </form>

      {dropdownOpen &&
        (suggestions.length > 0 ||
          suggestionsLoading ||
          autocompleteError ||
          searchMessage) && (
          <div className="absolute left-0 right-0 mt-gutter-xs rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-lg z-30 overflow-hidden">
            {suggestionsLoading && suggestions.length === 0 && (
              <div className="px-gutter-lg py-gutter-md font-body text-body-sm text-light-on-surface-variant">
                Searching places...
              </div>
            )}

            {autocompleteError && (
              <div className="px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm font-body text-body-sm text-light-on-error-container bg-light-error-container">
                <span>Search suggestions unavailable.</span>
                <button
                  type="button"
                  onClick={retryAutocomplete}
                  className="font-label text-label-sm underline shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {searchMessage && !autocompleteError && (
              <div className="px-gutter-lg py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                {searchMessage}
              </div>
            )}

            {suggestions.length > 0 && (
              <ul
                role="listbox"
                className="divide-y divide-light-outline-variant/40 max-h-56 overflow-y-auto"
              >
                {suggestions.map((suggestion) => {
                  const pred = suggestion.placePrediction;
                  if (!pred) return null;
                  return (
                    <li key={pred.placeId || pred.text.text}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSuggestion(suggestion)}
                        className="w-full text-left px-gutter-lg py-gutter-sm hover:bg-light-surface-container-low transition-colors flex items-center gap-gutter-sm"
                      >
                        <span
                          className="material-symbols-outlined text-title-md text-light-secondary shrink-0"
                          aria-hidden="true"
                        >
                          location_on
                        </span>
                        <span className="font-body text-body-md text-light-on-surface truncate">
                          {pred.text.text}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
    </div>
  );

  return (
    <article className="order-2 lg:order-none bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
      <header className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            <span className="lg:hidden">2.</span>
            <span className="hidden lg:inline">3.</span> Pin Location
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            <span className="lg:hidden">
              Search or tap the map to drop GPS pin
            </span>
            <span className="hidden lg:inline">
              Search a place or click anywhere on the map to set GPS coordinates
            </span>
          </p>
        </div>

        <div className="hidden lg:flex flex-wrap items-center gap-gutter-md">
          <label className="flex items-center gap-gutter-sm">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Coordinates
            </span>
            <div className="relative flex items-center">
              <span
                className="material-symbols-outlined text-title-md text-light-secondary absolute left-gutter-md pointer-events-none"
                aria-hidden="true"
              >
                location_on
              </span>
              <input
                id="coords-input"
                type="text"
                value={coordsInput}
                onChange={(e) => {
                  setCoordsInput(e.target.value);
                  setCoordsError(false);
                }}
                onBlur={commitCoordinatesInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitCoordinatesInput();
                  }
                }}
                aria-invalid={coordsError}
                className={`w-56 rounded-md bg-light-surface-container-low border pl-10 pr-gutter-md py-gutter-xs font-mono text-mono-md text-light-on-surface tabular-nums focus:bg-light-surface-container-lowest focus:outline-none focus:ring-1 ${
                  coordsError
                    ? 'border-light-error focus:border-light-error focus:ring-light-error'
                    : 'border-light-outline-variant focus:border-light-primary focus:ring-light-primary'
                }`}
              />
            </div>
          </label>
        </div>
      </header>

      <div className="lg:hidden">{renderSearchBar('mobile')}</div>

      <div
        id="map-canvas"
        className="relative w-full h-52 lg:h-80 rounded-md overflow-hidden border border-light-outline-variant bg-light-surface-container-low"
      >
        <div className="hidden lg:block absolute top-gutter-lg left-gutter-lg right-gutter-lg max-w-md z-10">
          {renderSearchBar('desktop')}
        </div>

        {!useFallbackTile ? (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={coordinates}
            defaultZoom={12}
            gestureHandling="greedy"
            disableDefaultUI={true}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={(ev) => {
              const latLng = ev.detail.latLng;
              if (latLng) {
                onChangeCoordinates(
                  {lat: latLng.lat, lng: latLng.lng},
                  'Pinned Spot'
                );
              }
            }}
            style={{width: '100%', height: '100%'}}
          >
            <AdvancedMarker
              position={coordinates}
              title={pinLabel}
              draggable={true}
              onDragEnd={(ev) => {
                const latLng = ev.latLng;
                if (latLng) {
                  onChangeCoordinates(
                    {lat: latLng.lat(), lng: latLng.lng()},
                    pinLabel
                  );
                }
              }}
            >
              <div className="flex flex-col items-center cursor-grab active:cursor-grabbing">
                <div className="px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant shadow-sm mb-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface whitespace-nowrap">
                    {pinLabel}
                  </span>
                </div>
                <div className="w-9 h-9 rounded-full bg-light-surface-container-lowest border-2 border-light-secondary shadow-md flex items-center justify-center">
                  <span
                    className="material-symbols-outlined text-headline-sm text-light-secondary"
                    style={{fontVariationSettings: "'FILL' 1"}}
                    aria-hidden="true"
                  >
                    location_on
                  </span>
                </div>
              </div>
            </AdvancedMarker>
          </GoogleMap>
        ) : (
          <div
            onClick={handleFallbackMapClick}
            className="relative w-full h-full cursor-crosshair"
          >
            <img
              src={FALLBACK_MAP_TILE_URL}
              alt="Cartographic map of Big Sur coastline"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover select-none pointer-events-none"
            />
            <div
              className="absolute z-10 -translate-x-1/2 -translate-y-full pointer-events-none"
              style={{
                left: `${fallbackPinPos.xPct}%`,
                top: `${fallbackPinPos.yPct}%`,
              }}
            >
              <div className="flex flex-col items-center">
                <div className="hidden lg:block px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant shadow-sm mb-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface whitespace-nowrap">
                    {pinLabel}
                  </span>
                </div>
                <div className="w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-light-surface-container-lowest border-2 border-light-secondary shadow-md flex items-center justify-center">
                  <span
                    className="material-symbols-outlined text-title-md lg:text-headline-sm text-light-secondary"
                    style={{fontVariationSettings: "'FILL' 1"}}
                    aria-hidden="true"
                  >
                    location_on
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="absolute bottom-gutter-sm right-gutter-sm lg:bottom-gutter-lg lg:right-gutter-lg z-10 flex flex-col gap-gutter-xs">
          <button
            type="button"
            onClick={handleCenterOnPin}
            aria-label="Center on pin"
            className="inline-flex items-center justify-center w-9 h-9 lg:w-10 lg:h-10 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant shadow-md hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              my_location
            </span>
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            className="hidden lg:inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant shadow-md hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              add
            </span>
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out"
            className="hidden lg:inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant shadow-md hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              remove
            </span>
          </button>
        </div>
      </div>

      <label className="lg:hidden flex flex-col gap-gutter-xs w-full">
        <span className="font-label text-label-sm text-light-on-surface">
          Coordinates (Lat, Lng)
        </span>
        <div className="relative flex items-center">
          <span
            className="material-symbols-outlined text-title-md text-light-secondary absolute left-gutter-md pointer-events-none"
            aria-hidden="true"
          >
            location_on
          </span>
          <input
            type="text"
            value={coordsInput}
            onChange={(e) => {
              setCoordsInput(e.target.value);
              setCoordsError(false);
            }}
            onBlur={commitCoordinatesInput}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitCoordinatesInput();
              }
            }}
            aria-invalid={coordsError}
            className={`w-full rounded-md bg-light-surface-container-low border pl-10 pr-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:bg-light-surface-container-lowest focus:outline-none focus:ring-1 ${
              coordsError
                ? 'border-light-error focus:border-light-error focus:ring-light-error'
                : 'border-light-outline-variant focus:border-light-primary focus:ring-light-primary'
            }`}
          />
        </div>
      </label>
    </article>
  );
};

const FallbackLocationMapCard: React.FC<InnerCardProps> = ({
  coordinates,
  pinLabel,
  onChangeCoordinates,
}) => {
  const [coordsInput, setCoordsInput] = useState(() =>
    formatCoordinates(coordinates)
  );
  const [coordsError, setCoordsError] = useState(false);
  const [pinPos, setPinPos] = useState({xPct: 52, yPct: 54});

  useEffect(() => {
    setCoordsInput(formatCoordinates(coordinates));
    setCoordsError(false);
  }, [coordinates]);

  const commitCoordinatesInput = () => {
    const parsed = parseCoordinatesInput(coordsInput);
    if (!parsed) {
      setCoordsError(true);
      return;
    }
    setCoordsError(false);
    onChangeCoordinates(parsed, 'Custom Coordinates');
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(
      8,
      Math.min(92, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const yPct = Math.max(
      20,
      Math.min(90, ((e.clientY - rect.top) / rect.height) * 100)
    );
    setPinPos({xPct, yPct});
    const lat = Number((36.2704 + (54 - yPct) * 0.004).toFixed(4));
    const lng = Number((-121.8081 + (xPct - 52) * 0.005).toFixed(4));
    onChangeCoordinates({lat, lng}, 'Big Sur Coast');
  };

  return (
    <article className="order-2 lg:order-none bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
      <header className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            <span className="lg:hidden">2.</span>
            <span className="hidden lg:inline">3.</span> Pin Location
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Click anywhere on the map or enter coordinates manually
          </p>
        </div>

        <label className="hidden lg:flex items-center gap-gutter-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Coordinates
          </span>
          <div className="relative flex items-center">
            <span
              className="material-symbols-outlined text-title-md text-light-secondary absolute left-gutter-md pointer-events-none"
              aria-hidden="true"
            >
              location_on
            </span>
            <input
              id="coords-input"
              type="text"
              value={coordsInput}
              onChange={(e) => {
                setCoordsInput(e.target.value);
                setCoordsError(false);
              }}
              onBlur={commitCoordinatesInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitCoordinatesInput();
                }
              }}
              aria-invalid={coordsError}
              className={`w-56 rounded-md bg-light-surface-container-low border pl-10 pr-gutter-md py-gutter-xs font-mono text-mono-md text-light-on-surface tabular-nums focus:bg-light-surface-container-lowest focus:outline-none focus:ring-1 ${
                coordsError
                  ? 'border-light-error focus:border-light-error focus:ring-light-error'
                  : 'border-light-outline-variant focus:border-light-primary focus:ring-light-primary'
              }`}
            />
          </div>
        </label>
      </header>

      <div
        id="map-canvas"
        onClick={handleMapClick}
        className="relative w-full h-52 lg:h-80 rounded-md overflow-hidden border border-light-outline-variant bg-light-surface-container-low cursor-crosshair"
      >
        <img
          src={FALLBACK_MAP_TILE_URL}
          alt="Cartographic map of Big Sur coastline"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover select-none pointer-events-none"
        />
        <div
          className="absolute z-10 -translate-x-1/2 -translate-y-full pointer-events-none"
          style={{left: `${pinPos.xPct}%`, top: `${pinPos.yPct}%`}}
        >
          <div className="flex flex-col items-center">
            <div className="hidden lg:block px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant shadow-sm mb-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface whitespace-nowrap">
                {pinLabel}
              </span>
            </div>
            <div className="w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-light-surface-container-lowest border-2 border-light-secondary shadow-md flex items-center justify-center">
              <span
                className="material-symbols-outlined text-title-md lg:text-headline-sm text-light-secondary"
                style={{fontVariationSettings: "'FILL' 1"}}
                aria-hidden="true"
              >
                location_on
              </span>
            </div>
          </div>
        </div>
      </div>

      <label className="lg:hidden flex flex-col gap-gutter-xs w-full">
        <span className="font-label text-label-sm text-light-on-surface">
          Coordinates (Lat, Lng)
        </span>
        <div className="relative flex items-center">
          <span
            className="material-symbols-outlined text-title-md text-light-secondary absolute left-gutter-md pointer-events-none"
            aria-hidden="true"
          >
            location_on
          </span>
          <input
            type="text"
            value={coordsInput}
            onChange={(e) => {
              setCoordsInput(e.target.value);
              setCoordsError(false);
            }}
            onBlur={commitCoordinatesInput}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitCoordinatesInput();
              }
            }}
            aria-invalid={coordsError}
            className={`w-full rounded-md bg-light-surface-container-low border pl-10 pr-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums focus:bg-light-surface-container-lowest focus:outline-none focus:ring-1 ${
              coordsError
                ? 'border-light-error focus:border-light-error focus:ring-light-error'
                : 'border-light-outline-variant focus:border-light-primary focus:ring-light-primary'
            }`}
          />
        </div>
      </label>
    </article>
  );
};
