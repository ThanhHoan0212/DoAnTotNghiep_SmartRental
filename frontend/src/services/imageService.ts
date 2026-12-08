import { api, requestBlob } from './api';
export type ImagePurpose = 'ROOM' | 'AVATAR' | 'METER' | 'EVIDENCE';
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export async function uploadImage(file: File, purpose: ImagePurpose, contractId?: string): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/gif'].includes(file.type) || file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    throw new Error('Chọn ảnh JPG, PNG hoặc GIF, dung lượng tối đa 5 MB.');
  }
  const form = new FormData();
  form.append('file', file);
  form.append('purpose', purpose);
  if (contractId) form.append('contractId', contractId);
  const result = await api.post<{ id: string; url: string }>('/media/images', form);
  return result.data.url;
}
export function isPrivateImage(url: string) {
  return /^\/api\/v1\/media\/images\/[0-9a-f-]+\/content$/i.test(url);
}
export async function imagePreviewUrl(url: string) {
  return isPrivateImage(url) ? URL.createObjectURL(await requestBlob(url.replace(/^\/api\/v1/, ''))) : url;
}
