import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { EmptyState, RoomCard } from '@/src/components/RoomCard';
import { PageHeading, Screen } from '@/src/components/Screen';
import { useAuth } from '@/src/auth/AuthContext';
import { api } from '@/src/lib/api';
import { theme } from '@/src/theme';
import type { NlpSearchResponse, PageResponse, RoomSummary } from '@/src/types';

const examples = ['Dưới 4 triệu ở Bình Thạnh', 'Gần trường đại học', 'Có máy lạnh và ban công'];

export default function SearchScreen() {
  const params = useLocalSearchParams<{ district?: string }>();
  return <SearchContent key={params.district || ''} initialDistrict={params.district || ''} />;
}

function SearchContent({ initialDistrict }: { initialDistrict: string }) {
  const { user } = useAuth();
  const [query, setQuery] = useState(initialDistrict ? `Phòng trọ ở ${initialDistrict}` : '');
  const [district, setDistrict] = useState(initialDistrict);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(Boolean(initialDistrict));
  const [searched, setSearched] = useState(Boolean(initialDistrict));
  const [error, setError] = useState('');
  const [insight, setInsight] = useState('');

  useEffect(() => {
    if (!initialDistrict) return;
    let active = true;
    api.post<NlpSearchResponse>('/rooms/search/nlp', { queryText: `Phòng trọ ở ${initialDistrict}`, page: 0, size: 12 })
      .then(response => { if (active) { setRooms(response.results?.content || []); setInsight(`Khu vực: ${initialDistrict}`); } })
      .catch(searchError => { if (active) setError(searchError instanceof Error ? searchError.message : 'Chưa tìm được phòng phù hợp.'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [initialDistrict]);

  const searchNlp = async (text: string) => {
    if (!text.trim()) {
      setError('Hãy mô tả loại phòng bạn đang tìm.');
      return;
    }
    setBusy(true); setSearched(true); setError(''); setInsight('');
    try {
      const response = await api.post<NlpSearchResponse>('/rooms/search/nlp', { queryText: text, page: 0, size: 12 });
      setRooms(response.results?.content || []);
      const parts = [response.parsedQuery?.district, response.parsedQuery?.maxPrice ? `tối đa ${new Intl.NumberFormat('vi-VN').format(response.parsedQuery.maxPrice)} đ` : undefined, ...(response.parsedQuery?.detectedAmenities || [])].filter(Boolean);
      setInsight(parts.length ? `Đã nhận diện: ${parts.join(' · ')}` : 'AI đã phân tích nội dung tìm kiếm của bạn.');
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : 'Chưa tìm được phòng phù hợp.');
      setRooms([]);
    } finally { setBusy(false); }
  };

  const searchDistrict = async () => {
    setBusy(true); setSearched(true); setError(''); setInsight('');
    try {
      const params = new URLSearchParams({ page: '0', size: '12' });
      if (district.trim()) params.set('district', district.trim());
      const page = await api.get<PageResponse<RoomSummary>>(`/rooms?${params.toString()}`);
      setRooms(page.content || []);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : 'Chưa tải được phòng.');
      setRooms([]);
    } finally { setBusy(false); }
  };

  const toggleFavorite = async (room: RoomSummary) => {
    if (!user) {
      Alert.alert('Đăng nhập để lưu tin', 'Đăng nhập để quản lý các phòng bạn quan tâm.', [
        { text: 'Để sau', style: 'cancel' }, { text: 'Đăng nhập', onPress: () => router.push('/login') },
      ]);
      return;
    }
    try {
      const result = await api.post<{ isFavorited: boolean }>(`/favorites/${room.id}/toggle`);
      setFavoriteIds((ids) => result.isFavorited ? [...new Set([...ids, room.id])] : ids.filter((id) => id !== room.id));
    } catch (favoriteError) { Alert.alert('Chưa lưu được tin', favoriteError instanceof Error ? favoriteError.message : 'Vui lòng thử lại.'); }
  };

  return (
    <Screen contentStyle={styles.screen}>
      <PageHeading eyebrow="TÌM KIẾM THÔNG MINH" title="Tìm phòng phù hợp" subtitle="Mô tả mong muốn của bạn để AI lọc tin đăng nhanh hơn." />
      <View style={styles.aiPanel}>
        <View style={styles.inputHeading}><Ionicons name="sparkles" color={theme.colors.green} size={17} /><Text style={styles.inputLabel}>Bạn muốn tìm phòng như thế nào?</Text></View>
        <TextInput value={query} onChangeText={setQuery} placeholder="Ví dụ: phòng dưới 4 triệu ở Bình Thạnh, có ban công..." placeholderTextColor="#98A294" multiline textAlignVertical="top" style={styles.queryInput} returnKeyType="search" onSubmitEditing={() => void searchNlp(query)} />
        <Pressable style={styles.primaryButton} onPress={() => void searchNlp(query)} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <><Ionicons name="search" size={17} color="#fff" /><Text style={styles.primaryButtonText}>Tìm với AI</Text></>}
        </Pressable>
        <View style={styles.examples}><Text style={styles.exampleLabel}>GỢI Ý</Text><View style={styles.chips}>{examples.map((item) => <Pressable key={item} onPress={() => { setQuery(item); void searchNlp(item); }} style={styles.chip}><Text style={styles.chipText}>{item}</Text></Pressable>)}</View></View>
      </View>

      <View style={styles.filterPanel}>
        <View style={styles.filterTitle}><Ionicons name="options-outline" size={17} color={theme.colors.green} /><Text style={styles.inputLabel}>Lọc theo khu vực</Text></View>
        <View style={styles.filterRow}>
          <TextInput value={district} onChangeText={setDistrict} placeholder="Quận / huyện" placeholderTextColor="#98A294" style={styles.districtInput} returnKeyType="search" onSubmitEditing={() => void searchDistrict()} />
          <Pressable onPress={() => void searchDistrict()} style={styles.filterButton}><Text style={styles.filterButtonText}>Lọc</Text></Pressable>
        </View>
      </View>

      {insight ? <View style={styles.insight}><Ionicons name="checkmark-circle" size={17} color={theme.colors.green} /><Text style={styles.insightText}>{insight}</Text></View> : null}
      <View style={styles.resultsHeader}><View><Text style={styles.resultEyebrow}>{searched ? 'KẾT QUẢ' : 'DANH SÁCH MỚI'}</Text><Text style={styles.resultTitle}>{searched ? `${rooms.length} phòng phù hợp` : 'Phòng trọ đang cho thuê'}</Text></View><Ionicons name="swap-vertical-outline" size={20} color={theme.colors.muted} /></View>
      {busy ? <View style={styles.loading}><ActivityIndicator color={theme.colors.green} /><Text style={styles.loadingText}>Đang tìm phòng...</Text></View> : null}
      {!busy && error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text></View> : null}
      {!busy && !error && rooms.length === 0 ? <EmptyState title={searched ? 'Chưa tìm thấy phòng phù hợp' : 'Đang tải danh sách'} subtitle={searched ? 'Thử mô tả khu vực hoặc ngân sách khác nhé.' : 'Nhập mô tả để AI tìm phòng phù hợp cho bạn.'} icon="search-outline" /> : null}
      {!busy && rooms.map((room) => <RoomCard key={room.id} room={room} favorited={favoriteIds.includes(room.id)} onFavorite={toggleFavorite} />)}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 14, gap: 16 },
  aiPanel: { padding: 16, backgroundColor: '#EAF2E8', borderWidth: 1, borderColor: '#D9E5D5', borderRadius: 20, gap: 12 },
  inputHeading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  inputLabel: { color: theme.colors.ink, fontSize: 13, fontWeight: '800' },
  queryInput: { minHeight: 90, borderRadius: 13, borderWidth: 1, borderColor: '#DDE6D9', backgroundColor: '#FFFFFF', color: theme.colors.ink, padding: 13, fontSize: 13, lineHeight: 19 },
  primaryButton: { minHeight: 47, backgroundColor: theme.colors.green, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  examples: { gap: 7 },
  exampleLabel: { color: '#80937B', fontSize: 9, fontWeight: '800', letterSpacing: 0.9 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 9, paddingVertical: 7, backgroundColor: '#FFFFFF', borderRadius: 15 },
  chipText: { color: '#667960', fontSize: 10, fontWeight: '600' },
  filterPanel: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line, borderRadius: 17, padding: 14, gap: 10 },
  filterTitle: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  filterRow: { flexDirection: 'row', gap: 8 },
  districtInput: { minHeight: 44, flex: 1, paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: theme.colors.line, color: theme.colors.ink, fontSize: 12 },
  filterButton: { minWidth: 66, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.greenSoft, borderRadius: 11 },
  filterButtonText: { color: theme.colors.green, fontSize: 12, fontWeight: '800' },
  insight: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 11, borderRadius: 12, backgroundColor: '#EFF7EF' },
  insightText: { flex: 1, color: '#537653', fontSize: 11, lineHeight: 16 },
  resultsHeader: { marginTop: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  resultEyebrow: { color: '#799171', fontSize: 9, fontWeight: '800', letterSpacing: 1, marginBottom: 3 },
  resultTitle: { color: theme.colors.ink, fontWeight: '800', fontSize: 17 },
  loading: { padding: 28, alignItems: 'center', gap: 9 },
  loadingText: { color: theme.colors.muted, fontSize: 12 },
  error: { padding: 14, borderRadius: 14, backgroundColor: '#FFF0ED' },
  errorText: { color: theme.colors.red, fontSize: 12 },
});
