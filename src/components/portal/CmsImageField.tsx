'use client';
import {shrinkImage} from '@/client/shrink-image';
import {MAX_UPLOAD_BYTES,readApiJson} from '@/client/api-response.mjs';
import {useState,useRef} from 'react';
import Image from 'next/image';

let activeUploads=0;
export type MediaAsset = {
  id: string;
  alt: string;
  status: string;
};

export interface CmsImageFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  media?: MediaAsset[];
  disabled?: boolean;
  path?: string;
  onBusyChange?: (busy: boolean) => void;
}

export function CmsImageField({
  label,
  value,
  onChange,
  media = [],
  disabled = false,
  path = '',
  onBusyChange
}: CmsImageFieldProps) {
  const [mode, setMode] = useState<'view' | 'upload' | 'library'>(value ? 'view' : media.some(m => m.status === 'ready') ? 'library' : 'upload');
  const [altText, setAltText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [previewError, setPreviewError] = useState(false);
  const [query, setQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const readyMedia = media.filter(m => m.status === 'ready');
  const selectedMedia = readyMedia.find(m => m.id === value);
  const previewUrl = value ? `/api/v1/teacher/website/media/${value}/preview` : null;

  async function handleFileUpload(original: File) {
    if (!original) return;
    const file = await shrinkImage(original);
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) {
      setError('Please select a JPEG, PNG, WebP or AVIF image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Image must be under 4 MB in size.');
      return;
    }

    setUploading(true);
    window.dispatchEvent(new CustomEvent('educentre:media-busy',{detail:++activeUploads}));
    onBusyChange?.(true);
    setError('');
    const effectiveAlt = altText.trim() || `${label} image`;

    try {
      const response = await fetch('/api/v1/teacher/website/media/upload', {
        method: 'POST',
        headers: {
          'Content-Type': file.type,
          'x-musa-ui': '1',
          'Idempotency-Key': crypto.randomUUID(),
          'x-media-id': crypto.randomUUID(),
          'x-media-alt': effectiveAlt
        },
        body: file
      });

      const body = await readApiJson(response);
      if (!response.ok || !body.success || typeof body.data?.id !== 'string') {
        throw new Error(body.error?.code ?? 'UPLOAD_FAILED');
      }

      onChange(body.data.id);
      window.dispatchEvent(new Event('educentre:media-uploaded'));
      setMode('view');
      setAltText('');
      setPreviewError(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setError((err as Error).message || 'Failed to upload image.');
    } finally {
      setUploading(false);
      window.dispatchEvent(new CustomEvent('educentre:media-busy',{detail:--activeUploads}));
      onBusyChange?.(false);
    }
  }

  return (
    <div className="cms-image-field-root" aria-label={path || label}>
      <span className="cms-image-field-label">{label}</span>

      {/* VIEW STATE */}
      {value && mode === 'view' && (
        <div className="cms-image-preview-card">
          <div className="cms-image-thumb-wrap">
            {!previewError && previewUrl ? (
              <Image
                unoptimized
                src={previewUrl}
                alt={selectedMedia?.alt || label}
                width={160}
                height={120}
                className="cms-image-thumb"
                onError={() => setPreviewError(true)}
              />
            ) : (
              <div className="cms-image-thumb-fallback">
                <span>✦</span>
                <small>Image preview</small>
              </div>
            )}
          </div>
          <div className="cms-image-info">
            <strong>{selectedMedia?.alt || 'Attached image'}</strong>
            <small>{value.slice(0, 8)}… · Verified ready</small>
            <div className="cms-image-actions">
              <button
                type="button"
                className="portal-secondary"
                disabled={disabled}
                onClick={() => setMode('upload')}
              >
                Replace image
              </button>
              <button
                type="button"
                className="portal-secondary cms-btn-remove"
                disabled={disabled}
                onClick={() => {
                  onChange('');
                  setMode('upload');
                }}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UPLOAD / LIBRARY PICKER MODES */}
      {(!value || mode !== 'view') && (
        <div className="cms-image-picker-panel">
          <div className="cms-image-picker-tabs">
            <button
              type="button"
              className={mode === 'upload' ? 'active' : ''}
              onClick={() => setMode('upload')}
            >
              Upload file
            </button>
            {readyMedia.length > 0 && (
              <button
                type="button"
                className={mode === 'library' ? 'active' : ''}
                onClick={() => setMode('library')}
              >
                From library ({readyMedia.length})
              </button>
            )}
            {value && (
              <button
                type="button"
                className="cms-tab-cancel"
                onClick={() => setMode('view')}
              >
                Cancel
              </button>
            )}
          </div>

          {error && <p className="portal-alert" role="alert">{error}</p>}

          {mode === 'upload' && (
            <div className="cms-image-upload-box">
              <label className="cms-file-input-label">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  disabled={disabled || uploading}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileUpload(file);
                  }}
                />
                <span className="cms-file-cta">
                  {uploading ? (
                    <span className="portal-spinner" />
                  ) : (
                    <span>📁 Click to choose an image (up to 4 MB)</span>
                  )}
                </span>
              </label>
              <label className="cms-alt-label">
                <span>Description / Alt text (optional)</span>
                <input
                  type="text"
                  maxLength={160}
                  value={altText}
                  placeholder={`Description for ${label.toLowerCase()}…`}
                  disabled={disabled || uploading}
                  onChange={e => setAltText(e.target.value)}
                />
              </label>
            </div>
          )}

          {mode === 'library' && (
            <div className="cms-image-library-box">
              {readyMedia.length > 8 && (
                <input
                  type="search"
                  className="cms-library-search"
                  aria-label={`Search ${label} images`}
                  placeholder="Search images by description…"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
              )}
              <div className="cms-library-grid" role="listbox" aria-label={`Choose ${label} from the library`}>
                {readyMedia.filter(m => !query.trim() || (m.alt || '').toLowerCase().includes(query.trim().toLowerCase())).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    role="option"
                    aria-selected={m.id === value}
                    className={'cms-library-tile' + (m.id === value ? ' is-selected' : '')}
                    disabled={disabled}
                    title={m.alt || 'Library image'}
                    onClick={() => { onChange(m.id); setMode('view'); setPreviewError(false); }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- private, signed-in preview route */}
                    <img src={`/api/v1/teacher/website/media/${m.id}/preview`} alt="" loading="lazy" decoding="async" />
                    <span>{m.alt || `Image ${m.id.slice(0, 8)}`}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
