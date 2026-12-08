import { useId, useRef, useState } from 'react';
import { uploadImage, type ImagePurpose } from '../services/imageService';
import UploadedImage from './UploadedImage';
import './ImageUploader.css';

interface Props {
  label: string;
  value: string[];
  onChange: (urls: string[]) => void;
  purpose: ImagePurpose;
  contractId?: string;
  max?: number;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
}
export default function ImageUploader({ label, value, onChange, purpose, contractId, max = 1, disabled, onBusyChange }: Props) {
  const id = useId();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function select(files: File[]) {
    if (locked.current || disabled || !files.length) return;
    if (max > 1 && value.length + files.length > max) { setError(`Bạn có thể chọn tối đa ${max} ảnh.`); return; }
    locked.current = true; setBusy(true); onBusyChange?.(true); setError('');
    const urls = max === 1 ? [] : [...value];
    try {
      for (const file of files) {
        urls.push(await uploadImage(file, purpose, contractId));
        // Keep each successful upload if a later file fails.
        onChange([...urls]);
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Chưa tải được ảnh. Vui lòng thử lại.'); }
    finally { locked.current = false; setBusy(false); onBusyChange?.(false); }
  }
  return <div className="image-uploader" aria-busy={busy}>
    <label htmlFor={id}>{label}</label>
    <input id={id} type="file" accept="image/jpeg,image/png,image/gif" multiple={max > 1}
      disabled={disabled || busy || (max > 1 && value.length >= max)}
      aria-describedby={`${id}-help`} onChange={e => { const files = Array.from(e.target.files || []); e.target.value = ''; void select(files); }} />
    <p id={`${id}-help`}>JPG, PNG hoặc GIF · tối đa 5 MB/ảnh{max > 1 ? ` · tối đa ${max} ảnh. Ảnh đầu là ảnh đại diện.` : ''}</p>
    {busy && <p role="status">Đang tải ảnh…</p>}
    {error && <p role="alert" className="image-uploader-error">{error}</p>}
    <div className="image-uploader-previews">{value.map((url, i) => <div key={url} className="image-uploader-item">
      <UploadedImage src={url} alt={`${label} ${i + 1}`} />
      <div>{max > 1 && i > 0 && <button type="button" disabled={busy || disabled} onClick={() => onChange([url, ...value.filter((_, n) => n !== i)])}>Đặt làm ảnh chính</button>}
        <button type="button" disabled={busy || disabled} aria-label={`Bỏ ${label.toLowerCase()} ${i + 1}`} onClick={() => onChange(value.filter((_, n) => n !== i))}>Bỏ ảnh</button></div>
    </div>)}</div>
  </div>;
}
