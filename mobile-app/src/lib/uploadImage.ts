import type { ImagePickerAsset } from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { api } from './api';

export async function uploadRoomImage(asset: ImagePickerAsset) {
  const context = ImageManipulator.manipulate(asset.uri);
  // Convert HEIC from iPhone and reduce large camera photos before sending.
  if (Math.max(asset.width, asset.height) > 1920) {
    context.resize(asset.width >= asset.height ? { width: 1920, height: null } : { height: 1920, width: null });
  }
  const rendered = await context.renderAsync();
  let image;
  try { image = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 }); }
  finally { rendered.release(); context.release(); }
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(image.uri)).blob();
    if (blob.size > 5 * 1024 * 1024) throw new Error('Ảnh vượt quá 5 MB. Vui lòng chọn ảnh nhỏ hơn.');
    form.append('file', blob, 'room.jpg');
  } else {
    // React Native's FormData accepts a local URI descriptor in place of a browser Blob.
    form.append('file', { uri: image.uri, name: 'room.jpg', type: 'image/jpeg' } as unknown as Blob);
  }
  form.append('purpose', 'ROOM');
  const result = await api.post<{ id: string; url: string }>('/media/images', form);
  return result.url;
}
