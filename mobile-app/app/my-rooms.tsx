import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, RoomCard } from '@/src/components/RoomCard';
import { useAuth } from '@/src/auth/AuthContext';
import { api } from '@/src/lib/api';
import { theme } from '@/src/theme';
import type { PageResponse, RoomSummary } from '@/src/types';

export default function MyRoomsScreen() {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!user || !['LANDLORD', 'ADMIN'].includes(user.role)) { setRooms([]); setBusy(false); return; }
    setBusy(true); setError('');
    try {
      const page = await api.get<PageResponse<RoomSummary>>('/rooms/my-rooms?page=0&size=30');
      setRooms(page.content || []);
    } catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Chưa tải được tin đăng.'); }
    finally { setBusy(false); }
  }, [user]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.topbar}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={20} color={theme.colors.ink} /></Pressable><View style={{ flex: 1 }}><Text style={styles.title}>Tin đăng của tôi</Text><Text style={styles.subtitle}>Theo dõi phòng và trạng thái duyệt</Text></View><Pressable onPress={() => router.push('/post-room')} style={styles.add}><Ionicons name="add" size={23} color="#FFFFFF" /></Pressable></View>
      <ScrollView contentContainerStyle={styles.content}>
        {!user ? <View style={styles.guest}><Text style={styles.guestTitle}>Đăng nhập với tài khoản chủ nhà</Text><Pressable onPress={() => router.push('/login')} style={styles.button}><Text style={styles.buttonText}>Đăng nhập</Text></Pressable></View> : null}
        {user && !['LANDLORD', 'ADMIN'].includes(user.role) ? <View style={styles.guest}><Ionicons name="key-outline" size={25} color={theme.colors.green} /><Text style={styles.guestTitle}>Tính năng dành cho chủ nhà</Text><Text style={styles.subtitle}>Tài khoản người thuê không thể quản lý tin đăng.</Text></View> : null}
        {user && busy ? <View style={styles.loading}><ActivityIndicator color={theme.colors.green} /><Text style={styles.subtitle}>Đang tải tin đăng...</Text></View> : null}
        {user && error ? <Pressable onPress={() => void load()} style={styles.error}><Text style={styles.errorText}>{error}</Text><Text style={styles.retry}>Thử lại</Text></Pressable> : null}
        {user && !busy && !error && rooms.length === 0 ? <EmptyState title="Chưa có tin đăng" subtitle="Tạo tin đầu tiên để chia sẻ phòng đang cho thuê." icon="business-outline" /> : null}
        {user && ['LANDLORD', 'ADMIN'].includes(user.role) ? rooms.map((room) => <RoomCard key={room.id} room={room} />) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  topbar: { minHeight: 61, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: theme.colors.line },
  back: { width: 38, height: 38, borderRadius: 13, backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.colors.ink, fontSize: 14, fontWeight: '800' },
  subtitle: { color: theme.colors.muted, fontSize: 10, marginTop: 3 },
  add: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: theme.colors.green },
  content: { padding: 18, paddingBottom: 32, gap: 12 },
  guest: { alignItems: 'center', padding: 24, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: '#FFFFFF', gap: 10 },
  guestTitle: { color: theme.colors.ink, fontSize: 15, fontWeight: '800' },
  button: { alignSelf: 'stretch', minHeight: 43, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.green, borderRadius: 11 },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  loading: { alignItems: 'center', padding: 28, gap: 9 },
  error: { padding: 14, borderRadius: 13, backgroundColor: '#FFF0ED', gap: 7 },
  errorText: { color: theme.colors.red, fontSize: 12 },
  retry: { color: theme.colors.green, fontWeight: '800', fontSize: 12 },
});
