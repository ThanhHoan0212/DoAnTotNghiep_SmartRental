import { useEffect, useState } from 'react';
import { imagePreviewUrl } from '../services/imageService';

export default function UploadedImage({ src, alt, ...props }: React.ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const [result, setResult] = useState<{ source: string; url?: string; error?: string }>();
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    imagePreviewUrl(src).then(url => {
      if (url.startsWith('blob:')) objectUrl = url;
      if (active) setResult({ source: src, url });
      else if (objectUrl) URL.revokeObjectURL(objectUrl);
    }).catch(() => { if (active) setResult({ source: src, error: 'Không tải được ảnh. Vui lòng mở lại để thử lại.' }); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [src]);
  if (result?.source !== src) return <span role="status">Đang tải ảnh…</span>;
  if (result.error) return <span role="alert">{result.error}</span>;
  return <img {...props} src={result.url} alt={alt} />;
}
