import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveMediaUrl } from '@/src/lib/api';
import { formatCompactPrice } from '@/src/lib/format';
import { theme } from '@/src/theme';
import type { RoomSummary } from '@/src/types';

export function RoomCard({ room, favorited = false, onFavorite }: { room: RoomSummary; favorited?: boolean; onFavorite?: (room: RoomSummary) => void }) {
  const image = resolveMediaUrl(room.primaryImageUrl);
  const statusLabel: Record<string, string> = { APPROVED: 'ĐANG HIỂN THỊ', PENDING: 'CHỜ DUYỆT', REJECTED: 'CẦN CẬP NHẬT', HIDDEN: 'ĐANG ẨN', RESERVED: 'ĐANG GIỮ CHỖ', RENTED: 'ĐÃ CHO THUÊ' };
  const isApproved = room.status === 'APPROVED';
  return (
    <View style={styles.card}>
      <Pressable onPress={() => router.push({ pathname: '/rooms/[id]', params: { id: room.id } })} accessibilityRole="button" accessibilityLabel={`Xem phòng ${room.title}`}>
        <View style={styles.imageFrame}>
          {image ? <Image source={{ uri: image }} style={styles.image} resizeMode="cover" /> : (
            <View style={styles.imagePlaceholder}><Ionicons name="home-outline" size={36} color="#92A78F" /><Text style={styles.imagePlaceholderText}>SmartRental</Text></View>
          )}
          <View style={[styles.status, !isApproved && styles.statusPending]}><Text style={[styles.statusText, !isApproved && styles.statusPendingText]}>{statusLabel[room.status] || 'CÒN PHÒNG'}</Text></View>
        </View>
        <View style={styles.body}>
          <View style={styles.metaRow}>
            <Text numberOfLines={1} style={styles.district}>{room.district || 'TP. Hồ Chí Minh'}</Text>
            <Text style={styles.area}>{room.area} m²</Text>
          </View>
          <Text numberOfLines={2} style={styles.title}>{room.title}</Text>
          <View style={styles.addressRow}>
            <Ionicons name="location-outline" size={14} color={theme.colors.muted} />
            <Text numberOfLines={1} style={styles.address}>{room.address || room.city}</Text>
          </View>
          <Text style={styles.price}>{formatCompactPrice(room.price)}</Text>
        </View>
      </Pressable>
      {onFavorite ? (
        <Pressable onPress={() => onFavorite(room)} style={styles.favorite} accessibilityRole="button" accessibilityLabel={favorited ? 'Bỏ lưu tin' : 'Lưu tin'}>
          <Ionicons name={favorited ? 'heart' : 'heart-outline'} size={19} color={favorited ? theme.colors.red : theme.colors.ink} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({ title, subtitle, icon = 'home-outline' }: { title: string; subtitle: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Ionicons name={icon} size={25} color={theme.colors.green} /></View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySubtitle}>{subtitle}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.surface, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.line, marginBottom: 14 },
  imageFrame: { height: 178, backgroundColor: '#E7EEE2' },
  image: { width: '100%', height: '100%' },
  imagePlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: '#E7EEE2' },
  imagePlaceholderText: { color: '#7F947B', fontSize: 12, fontWeight: '700' },
  status: { position: 'absolute', left: 12, top: 12, borderRadius: 20, backgroundColor: '#EAF8F0', paddingHorizontal: 10, paddingVertical: 6 },
  statusText: { color: theme.colors.green, fontSize: 9, fontWeight: '800', letterSpacing: 0.3 },
  statusPending: { backgroundColor: '#FFF2DC' },
  statusPendingText: { color: '#A06A16' },
  favorite: { position: 'absolute', top: 11, right: 11, width: 38, height: 38, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFE8' },
  body: { padding: 15, gap: 8 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  district: { flex: 1, color: theme.colors.muted, fontSize: 11, fontWeight: '700' },
  area: { color: theme.colors.muted, fontSize: 11 },
  title: { color: theme.colors.ink, fontSize: 15, lineHeight: 21, fontWeight: '700', minHeight: 40 },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  address: { color: theme.colors.muted, flex: 1, fontSize: 11 },
  price: { color: theme.colors.green, fontSize: 16, fontWeight: '800', marginTop: 2 },
  empty: { alignItems: 'center', padding: 26, gap: 9, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors.line, borderRadius: 18, backgroundColor: '#FFFFFFA6' },
  emptyIcon: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.greenSoft },
  emptyTitle: { color: theme.colors.ink, fontWeight: '700', fontSize: 15 },
  emptySubtitle: { color: theme.colors.muted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
});
