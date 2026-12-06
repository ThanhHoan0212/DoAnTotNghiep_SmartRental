import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { EmptyState, RoomCard } from '@/src/components/RoomCard';
import { PageHeading, Screen } from '@/src/components/Screen';
import { useAuth } from '@/src/auth/AuthContext';
import { api } from '@/src/lib/api';
import { theme } from '@/src/theme';
import type { PageResponse, RoomSummary } from '@/src/types';

export default function FavoritesScreen() {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) { setRooms([]); setBusy(false); return; }
    setBusy(true); setError('');
    try {
      const page = await api.get<PageResponse<RoomSummary>>('/favorites/my-favorites?page=0&size=30');
      setRooms(page.content || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Chưa tải được tin đã lưu.');
    } finally { setBusy(false); }
  }, [user]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const remove = async (room: RoomSummary) => {
    try {
      await api.delete<void>(`/favorites/${room.id}`);
      setRooms((items) => items.filter((item) => item.id !== room.id));
    } catch (removeError) { Alert.alert('Chưa bỏ lưu được tin', removeError instanceof Error ? removeError.message : 'Vui lòng thử lại.'); }
  };

  return (
    <Screen contentStyle={styles.screen}>
      <PageHeading eyebrow="BỘ SƯU TẬP CỦA BẠN" title="Phòng đã lưu" subtitle="Những nơi ở bạn muốn xem lại." />
      {!user ? (
        <View style={styles.guestCard}>
          <View style={styles.icon}><Ionicons name="heart" size={22} color={theme.colors.green} /></View>
          <Text style={styles.guestTitle}>Lưu lại phòng bạn thích</Text>
          <Text style={styles.guestCopy}>Đăng nhập để đồng bộ danh sách yêu thích với tài khoản của bạn.</Text>
          <Pressable onPress={() => router.push('/login')} style={styles.button}><Text style={styles.buttonText}>Đăng nhập</Text></Pressable>
        </View>
      ) : null}
      {user && busy ? <View style={styles.loading}><ActivityIndicator color={theme.colors.green} /><Text style={styles.loadingText}>Đang tải phòng đã lưu...</Text></View> : null}
      {user && error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text><Pressable onPress={() => void load()}><Text style={styles.retry}>Thử lại</Text></Pressable></View> : null}
      {user && !busy && !error && rooms.length === 0 ? <EmptyState title="Chưa có tin đã lưu" subtitle="Chạm biểu tượng trái tim trên phòng trọ để lưu tin." icon="heart-outline" /> : null}
      {user && rooms.map((room) => <RoomCard key={room.id} room={room} favorited onFavorite={remove} />)}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 14, gap: 14 },
  guestCard: { alignItems: 'center', padding: 25, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: '#FFFFFF', gap: 11 },
  icon: { width: 54, height: 54, borderRadius: 17, backgroundColor: theme.colors.greenSoft, alignItems: 'center', justifyContent: 'center' },
  guestTitle: { color: theme.colors.ink, fontSize: 17, fontWeight: '800' },
  guestCopy: { color: theme.colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  button: { alignSelf: 'stretch', minHeight: 45, marginTop: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.green, borderRadius: 12 },
  buttonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  loading: { alignItems: 'center', padding: 30, gap: 10 },
  loadingText: { color: theme.colors.muted, fontSize: 12 },
  error: { backgroundColor: '#FFF0ED', padding: 14, borderRadius: 13, gap: 9 },
  errorText: { color: theme.colors.red, fontSize: 12 },
  retry: { color: theme.colors.green, fontSize: 12, fontWeight: '800' },
});
