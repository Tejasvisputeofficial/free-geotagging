import React, {useRef, useState} from 'react';
import type {PhotoAsset} from '../types/geosnap';
import {formatBytes} from '../utils/exif';

interface PhotoCardProps {
  photo: PhotoAsset;
  onSelectFile: (file: File) => void;
  uploadError: string | null;
}

export const PhotoCard: React.FC<PhotoCardProps> = ({
  photo,
  onSelectFile,
  uploadError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  const handleOpenPicker = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImageLoadFailed(false);
      onSelectFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setImageLoadFailed(false);
      onSelectFile(file);
    }
  };

  return (
    <article className="order-1 lg:order-none lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg lg:p-gutter-xl flex flex-col justify-between gap-gutter-md lg:gap-gutter-lg h-full">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
        className="hidden"
        onChange={handleFileChange}
      />

      <header className="flex items-center justify-between gap-gutter-md">
        <div className="min-w-0">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            1. Photo
          </h2>
          <p className="hidden lg:block font-body text-body-sm text-light-on-surface-variant">
            JPG, PNG, or HEIC up to 25 MB
          </p>
          <p className="lg:hidden font-body text-body-sm text-light-on-surface-variant truncate tabular-nums">
            {photo.name} · {formatBytes(photo.sizeBytes)}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenPicker}
          className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-xs lg:px-gutter-lg lg:py-gutter-sm rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change shrink-0 whitespace-nowrap"
        >
          <span className="font-label text-label-sm lg:text-label-lg">
            <span className="lg:hidden">Replace</span>
            <span className="hidden lg:inline">Replace Photo</span>
          </span>
        </button>
      </header>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative rounded-md overflow-hidden bg-light-surface-container-low border transition-colors duration-state-change ${
          isDragging
            ? 'border-light-primary ring-2 ring-light-primary/30'
            : 'border-light-outline-variant'
        }`}
      >
        {!imageLoadFailed ? (
          <img
            src={photo.previewUrl}
            alt={`Preview of ${photo.name}`}
            referrerPolicy="no-referrer"
            onError={() => setImageLoadFailed(true)}
            className="w-full h-44 lg:h-60 object-cover block"
          />
        ) : (
          <div className="w-full h-44 lg:h-60 flex flex-col items-center justify-center gap-gutter-sm bg-gradient-to-br from-light-surface-container-low to-light-surface-variant text-light-on-surface-variant px-gutter-lg text-center">
            <span
              className="material-symbols-outlined text-headline-md text-light-primary"
              aria-hidden="true"
            >
              image
            </span>
            <span className="font-mono text-mono-sm truncate max-w-full">
              {photo.name}
            </span>
            <button
              type="button"
              onClick={handleOpenPicker}
              className="font-label text-label-sm text-light-primary underline"
            >
              Choose another image
            </button>
          </div>
        )}

        {isDragging && (
          <div className="absolute inset-0 bg-light-primary/80 text-light-on-primary flex items-center justify-center">
            <span className="font-label text-label-lg">Drop photo to load</span>
          </div>
        )}
      </div>

      {uploadError && (
        <div
          role="alert"
          className="rounded-md bg-light-error-container text-light-on-error-container px-gutter-md py-gutter-sm font-body text-body-sm"
        >
          {uploadError}
        </div>
      )}

      <div className="flex items-center justify-between gap-gutter-md bg-light-surface-container-low rounded-md px-gutter-lg py-gutter-md">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <span
            className="material-symbols-outlined text-title-md text-light-primary shrink-0"
            aria-hidden="true"
          >
            image
          </span>
          <span className="font-mono text-mono-md text-light-on-surface truncate">
            {photo.name}
          </span>
        </div>
        <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums shrink-0">
          {formatBytes(photo.sizeBytes)}
          {photo.width > 0 && photo.height > 0
            ? ` · ${photo.width}×${photo.height}`
            : ''}
        </span>
      </div>
    </article>
  );
};
