import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { EmptyState, RoomCard } from '@/src/components/RoomCard';
import { Screen } from '@/src/components/Screen';
import { useAuth } from '@/src/auth/AuthContext';
import { api } from '@/src/lib/api';
import { theme } from '@/src/theme';
import type { PageResponse, RoomSummary } from '@/src/types';

const districts = ['Bình Thạnh', 'Quận 1', 'Thủ Đức', 'Gò Vấp'];

export default function HomeScreen() {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setLoadError('');
    try {
      const page = await api.get<PageResponse<RoomSummary>>('/rooms?page=0&size=8');
      setRooms(page.content || []);
      if (user) {
        const ids = await api.get<string[]>('/favorites/my-favorite-ids');
        setFavoriteIds(ids || []);
      } else setFavoriteIds([]);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Chưa tải được danh sách phòng.');
    } finally {
      setBusy(false);
    }
  }, [user]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const toggleFavorite = async (room: RoomSummary) => {
    if (!user) {
      Alert.alert('Đăng nhập để lưu tin', 'Bạn cần đăng nhập trước khi thêm phòng vào yêu thích.', [
        { text: 'Để sau', style: 'cancel' },
        { text: 'Đăng nhập', onPress: () => router.push('/login') },
      ]);
      return;
    }
    try {
      const result = await api.post<{ isFavorited: boolean }>(`/favorites/${room.id}/toggle`);
      setFavoriteIds((ids) => result.isFavorited ? [...new Set([...ids, room.id])] : ids.filter((id) => id !== room.id));
    } catch (error) {
      Alert.alert('Chưa lưu được tin', error instanceof Error ? error.message : 'Vui lòng thử lại.');
    }
  };

  const firstName = user?.fullName?.trim().split(/\s+/).at(-1) || 'bạn';

  return (
    <Screen contentStyle={styles.screen}>
      <View style={styles.topline}>
        <View style={styles.brandMark}><Ionicons name="business" size={20} color="#fff" /></View>
        <View><Text style={styles.brand}>SmartRental</Text><Text style={styles.brandCaption}>Ở tốt, sống an tâm</Text></View>
        <Pressable style={styles.avatarButton} onPress={() => router.push('/account')} accessibilityRole="button" accessibilityLabel="Mở tài khoản">
          {user?.avatarUrl ? <Text style={styles.avatarInitial}>{user.fullName?.[0]?.toUpperCase() || 'S'}</Text> : <Ionicons name="person-outline" size={19} color={theme.colors.green} />}
        </Pressable>
      </View>

      <View style={styles.intro}>
        <Text style={styles.hello}>Xin chào, {firstName} 👋</Text>
        <Text style={styles.introText}>Tìm một nơi ở phù hợp với nhịp sống của bạn.</Text>
      </View>

      <Pressable style={styles.searchHero} onPress={() => router.push('/search')}>
        <View style={styles.heroBadge}><Ionicons name="sparkles" size={14} color="#D6E9D2" /><Text style={styles.heroBadgeText}>TÌM KIẾM THÔNG MINH</Text></View>
        <Text style={styles.heroTitle}>Bạn đang tìm phòng như thế nào?</Text>
        <Text style={styles.heroCopy}>Mô tả bằng ngôn ngữ tự nhiên, AI sẽ gợi ý phòng phù hợp.</Text>
        <View style={styles.searchInput}>
          <Ionicons name="search" size={18} color={theme.colors.green} />
          <Text style={styles.searchPlaceholder}>Ví dụ: phòng gần trường, dưới 4 triệu...</Text>
          <Ionicons name="arrow-forward-circle" size={27} color={theme.colors.green} />
        </View>
        <View style={styles.heroCircle} />
      </Pressable>

      <View style={styles.quickRow}>
        <View style={styles.sectionHeading}>
          <View><Text style={styles.sectionEyebrow}>KHÁM PHÁ</Text><Text style={styles.sectionTitle}>Khu vực nổi bật</Text></View>
          <Pressable onPress={() => router.push('/search')}><Text style={styles.link}>Xem thêm</Text></Pressable>
        </View>
        <View style={styles.chips}>
          {districts.map((district) => (
            <Pressable key={district} onPress={() => router.push({ pathname: '/search', params: { district } })} style={styles.chip}>
              <Text style={styles.chipText}>{district}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.sectionHeading}>
        <View><Text style={styles.sectionEyebrow}>GỢI Ý CHO BẠN</Text><Text style={styles.sectionTitle}>Phòng trọ nổi bật</Text></View>
        <Pressable onPress={() => router.push('/search')}><Text style={styles.link}>Tất cả <Ionicons name="arrow-forward" size={12} color={theme.colors.green} /></Text></Pressable>
      </View>

      {busy ? <View style={styles.loading}><ActivityIndicator color={theme.colors.green} /><Text style={styles.loadingText}>Đang tìm phòng phù hợp...</Text></View> : null}
      {!busy && loadError ? <View style={styles.errorBox}><Text style={styles.errorText}>{loadError}</Text><Pressable onPress={() => void load()}><Text style={styles.link}>Thử lại</Text></Pressable></View> : null}
      {!busy && !loadError && rooms.length === 0 ? <EmptyState title="Chưa có phòng mới" subtitle="Danh sách phòng đã duyệt sẽ xuất hiện ở đây." /> : null}
      {!busy && rooms.map((room) => <RoomCard key={room.id} room={room} favorited={favoriteIds.includes(room.id)} onFavorite={toggleFavorite} />)}

      <View style={styles.footerCard}>
        <View style={styles.footerIcon}><Ionicons name="shield-checkmark-outline" size={23} color={theme.colors.green} /></View>
        <View style={{ flex: 1 }}><Text style={styles.footerTitle}>Tìm nhà an tâm hơn</Text><Text style={styles.footerCopy}>Thông tin phòng minh bạch, hỗ trợ xác thực chủ nhà.</Text></View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 8, gap: 18 },
  topline: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2 },
  brandMark: { width: 39, height: 39, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.green },
  brand: { color: theme.colors.green, fontSize: 16, fontWeight: '800', letterSpacing: -0.3 },
  brandCaption: { color: theme.colors.muted, fontSize: 10, marginTop: 1 },
  avatarButton: { marginLeft: 'auto', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line },
  avatarInitial: { color: theme.colors.green, fontWeight: '800', fontSize: 16 },
  intro: { gap: 4 },
  hello: { color: theme.colors.ink, fontSize: 21, fontWeight: '800' },
  introText: { color: theme.colors.muted, fontSize: 13 },
  searchHero: { position: 'relative', overflow: 'hidden', backgroundColor: '#174F39', borderRadius: 22, padding: 18, gap: 11 },
  heroBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroBadgeText: { color: '#D6E9D2', fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  heroTitle: { color: '#FFFFFF', fontSize: 20, lineHeight: 25, fontWeight: '800', maxWidth: '82%' },
  heroCopy: { color: '#D5E2D5', fontSize: 12, lineHeight: 18, maxWidth: '90%' },
  searchInput: { zIndex: 1, minHeight: 48, borderRadius: 13, backgroundColor: '#FFFFFF', paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 3 },
  searchPlaceholder: { flex: 1, color: '#8A978A', fontSize: 11 },
  heroCircle: { position: 'absolute', width: 150, height: 150, borderRadius: 80, borderWidth: 1, borderColor: '#FFFFFF16', right: -64, top: -58 },
  quickRow: { gap: 12 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginTop: 1 },
  sectionEyebrow: { color: '#799171', fontSize: 9, fontWeight: '800', letterSpacing: 1.1, marginBottom: 4 },
  sectionTitle: { color: theme.colors.ink, fontSize: 18, fontWeight: '800' },
  link: { color: theme.colors.green, fontSize: 12, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: '#FFFFFF', borderColor: theme.colors.line, borderWidth: 1, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9 },
  chipText: { color: '#61765F', fontSize: 11, fontWeight: '600' },
  loading: { alignItems: 'center', padding: 30, gap: 10 },
  loadingText: { color: theme.colors.muted, fontSize: 12 },
  errorBox: { padding: 16, borderRadius: 14, backgroundColor: '#FFF0ED', gap: 8 },
  errorText: { color: theme.colors.red, fontSize: 12, lineHeight: 18 },
  footerCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderRadius: 17, backgroundColor: '#EDF3E9' },
  footerIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#DDEAD8', alignItems: 'center', justifyContent: 'center' },
  footerTitle: { color: theme.colors.ink, fontSize: 13, fontWeight: '800', marginBottom: 3 },
  footerCopy: { color: theme.colors.muted, fontSize: 11, lineHeight: 16 },
});
