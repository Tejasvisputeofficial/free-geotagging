import React, {useState} from 'react';
import type {AiDetails} from '../types/geosnap';

interface AiDetailsCardProps {
  details: AiDetails;
  onChange: (next: AiDetails) => void;
  onGenerateWithGemini: () => void;
  isAnalyzing: boolean;
  analyzeError: string | null;
}

export const AiDetailsCard: React.FC<AiDetailsCardProps> = ({
  details,
  onChange,
  onGenerateWithGemini,
  isAnalyzing,
  analyzeError,
}) => {
  const [isAddingKeyword, setIsAddingKeyword] = useState(false);
  const [newKeyword, setNewKeyword] = useState('');

  const handleRemoveKeyword = (target: string) => {
    onChange({
      ...details,
      keywords: details.keywords.filter((kw) => kw !== target),
    });
  };

  const handleCommitKeyword = () => {
    const cleaned = newKeyword.trim().toLowerCase();
    if (cleaned && !details.keywords.includes(cleaned)) {
      onChange({
        ...details,
        keywords: [...details.keywords, cleaned],
      });
    }
    setNewKeyword('');
    setIsAddingKeyword(false);
  };

  return (
    <article className="order-3 lg:order-none lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg lg:p-gutter-xl flex flex-col justify-between gap-gutter-md lg:gap-gutter-lg h-full">
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            <span className="lg:hidden">3.</span>
            <span className="hidden lg:inline">2.</span> AI Details
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            <span className="lg:hidden">Editable EXIF title &amp; tags</span>
            <span className="hidden lg:inline">
              Suggested by Gemini from your photo — edit freely before export
            </span>
          </p>
        </div>

        <button
          id="generate-ai-btn"
          type="button"
          onClick={onGenerateWithGemini}
          disabled={isAnalyzing}
          className="inline-flex items-center justify-center gap-gutter-xs lg:gap-gutter-sm px-gutter-md py-gutter-xs lg:px-gutter-lg lg:py-gutter-sm rounded-full bg-light-surface-variant text-light-on-surface hover:bg-light-surface-container-high disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change shrink-0 whitespace-nowrap"
        >
          <span
            className={`material-symbols-outlined text-body-md lg:text-title-md text-light-primary ${
              isAnalyzing ? 'animate-spin' : ''
            }`}
            aria-hidden="true"
          >
            {isAnalyzing ? 'progress_activity' : 'auto_awesome'}
          </span>
          <span className="font-label text-label-sm lg:text-label-lg">
            {isAnalyzing ? (
              'Analyzing...'
            ) : (
              <>
                <span className="lg:hidden">Gemini AI</span>
                <span className="hidden lg:inline">Generate with Gemini</span>
              </>
            )}
          </span>
        </button>
      </header>

      {analyzeError && (
        <div
          role="alert"
          className="rounded-md bg-light-error-container text-light-on-error-container px-gutter-md py-gutter-sm font-body text-body-sm flex items-center justify-between gap-gutter-md"
        >
          <span>{analyzeError}</span>
          <button
            type="button"
            onClick={onGenerateWithGemini}
            className="font-label text-label-sm underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-col gap-gutter-md">
        <label className="flex flex-col gap-gutter-xs w-full">
          <span className="font-label text-label-sm text-light-on-surface">
            Photo title
          </span>
          <input
            id="ai-title-input"
            type="text"
            value={details.title}
            onChange={(e) => onChange({...details, title: e.target.value})}
            placeholder="Enter a descriptive photo title"
            className="w-full rounded-md bg-light-surface-container-low border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:bg-light-surface-container-lowest focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
          />
        </label>

        <label className="flex flex-col gap-gutter-xs w-full">
          <span className="font-label text-label-sm text-light-on-surface">
            <span className="lg:hidden">Description</span>
            <span className="hidden lg:inline">
              Description (Alt text &amp; EXIF caption)
            </span>
          </span>
          <textarea
            id="ai-desc-input"
            rows={2}
            value={details.description}
            onChange={(e) => onChange({...details, description: e.target.value})}
            placeholder="Describe the scene, lighting, and location"
            className="w-full rounded-md bg-light-surface-container-low border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:bg-light-surface-container-lowest focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
          />
        </label>

        <div className="flex flex-col gap-gutter-xs">
          <span className="hidden lg:block font-label text-label-sm text-light-on-surface">
            Keywords
          </span>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {details.keywords.map((kw) => (
              <span
                key={kw}
                className="inline-flex items-center gap-gutter-xs pl-gutter-md pr-gutter-sm py-gutter-xs rounded-full bg-light-surface-variant text-light-on-surface"
              >
                <span className="font-label text-label-sm">{kw}</span>
                <button
                  type="button"
                  aria-label={`Remove ${kw}`}
                  onClick={() => handleRemoveKeyword(kw)}
                  className="inline-flex items-center justify-center rounded-full p-0.5 text-light-on-surface-variant hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  <span
                    className="material-symbols-outlined text-body-md"
                    aria-hidden="true"
                  >
                    close
                  </span>
                </button>
              </span>
            ))}

            {isAddingKeyword ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCommitKeyword();
                }}
                className="inline-flex items-center gap-gutter-xs"
              >
                <input
                  type="text"
                  autoFocus
                  value={newKeyword}
                  onChange={(e) => setNewKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setNewKeyword('');
                      setIsAddingKeyword(false);
                    }
                  }}
                  placeholder="New keyword..."
                  className="w-36 rounded-full bg-light-surface-container-low border border-light-primary px-gutter-md py-gutter-xs font-body text-body-sm text-light-on-surface focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-gutter-md py-gutter-xs rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewKeyword('');
                    setIsAddingKeyword(false);
                  }}
                  className="px-gutter-sm py-gutter-xs rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-sm"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setIsAddingKeyword(true)}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change whitespace-nowrap"
              >
                <span className="font-label text-label-sm">
                  <span className="lg:hidden">+ Add</span>
                  <span className="hidden lg:inline">+ Add keyword</span>
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
