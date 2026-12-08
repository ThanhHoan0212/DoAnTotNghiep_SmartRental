import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthContext';
import { api, resolveMediaUrl } from '@/src/lib/api';
import { formatCompactPrice } from '@/src/lib/format';
import { theme } from '@/src/theme';
import type { ChatConversation, RoomDetail, User } from '@/src/types';

export default function RoomDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  return <RoomDetailContent key={`${id}-${user?.id || 'guest'}`} id={id} user={user} />;
}

function RoomDetailContent({ id, user }: { id: string; user: User | null }) {
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [favorited, setFavorited] = useState(false);
  const [busy, setBusy] = useState(true);
  const [imageIndex, setImageIndex] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<RoomDetail>(`/rooms/${id}`),
      user ? api.get<{ isFavorited?: boolean; favorited?: boolean }>(`/favorites/${id}/status`).catch(() => null) : Promise.resolve(null),
    ]).then(([nextRoom, favorite]) => {
      if (!active) return;
      setRoom(nextRoom);
      setFavorited(Boolean(favorite?.isFavorited ?? favorite?.favorited));
    }).catch((loadError) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Chưa tải được thông tin phòng.');
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [id, user]);

  const toggleFavorite = async () => {
    if (!user) {
      Alert.alert('Đăng nhập để lưu tin', 'Bạn cần đăng nhập trước khi thêm phòng vào yêu thích.', [
        { text: 'Để sau', style: 'cancel' }, { text: 'Đăng nhập', onPress: () => router.push('/login') },
      ]);
      return;
    }
    try {
      const result = await api.post<{ isFavorited: boolean }>(`/favorites/${id}/toggle`);
      setFavorited(result.isFavorited);
    } catch (favoriteError) { Alert.alert('Chưa lưu được tin', favoriteError instanceof Error ? favoriteError.message : 'Vui lòng thử lại.'); }
  };

  const contact = () => {
    if (room?.landlord?.phone) void Linking.openURL(`tel:${room.landlord.phone}`);
    else Alert.alert('Liên hệ chủ nhà', 'Chủ nhà chưa cập nhật số điện thoại.');
  };

  const startChat = async () => {
    if (!user) {
      Alert.alert('Đăng nhập để nhắn tin', 'Đăng nhập để trao đổi trực tiếp với chủ nhà.', [
        { text: 'Để sau', style: 'cancel' }, { text: 'Đăng nhập', onPress: () => router.push('/login') },
      ]);
      return;
    }
    try {
      const conversation = await api.post<ChatConversation>(`/chat/rooms/${id}`);
      router.push({ pathname: '/chat/[id]', params: { id: conversation.id, title: conversation.otherUserName || room?.landlord?.fullName, room: room?.title } });
    } catch (chatError) { Alert.alert('Chưa mở được cuộc trò chuyện', chatError instanceof Error ? chatError.message : 'Vui lòng thử lại.'); }
  };

  const images = room?.images?.length ? room.images : room?.primaryImageUrl ? [{ id: 'cover', imageUrl: room.primaryImageUrl, isPrimary: true }] : [];
  const imageUrl = resolveMediaUrl(images[imageIndex]?.imageUrl);
  const canContact = !user || user.id !== room?.landlord?.id;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.topbar}>
        <Pressable onPress={() => router.back()} style={styles.topButton} accessibilityLabel="Quay lại"><Ionicons name="arrow-back" size={20} color={theme.colors.ink} /></Pressable>
        <Text style={styles.topTitle}>Chi tiết phòng</Text>
        <Pressable onPress={() => void toggleFavorite()} style={styles.topButton} accessibilityLabel={favorited ? 'Bỏ lưu phòng' : 'Lưu phòng'}><Ionicons name={favorited ? 'heart' : 'heart-outline'} size={20} color={favorited ? theme.colors.red : theme.colors.ink} /></Pressable>
      </View>
      {busy ? <View style={styles.loading}><ActivityIndicator color={theme.colors.green} /><Text style={styles.loadingText}>Đang tải thông tin phòng...</Text></View> : null}
      {!busy && error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text><Pressable onPress={() => router.back()}><Text style={styles.backText}>Quay lại danh sách</Text></Pressable></View> : null}
      {!busy && room ? <>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.heroImage}>
            {imageUrl ? <Image source={{ uri: imageUrl }} style={styles.image} resizeMode="cover" /> : <View style={styles.imageFallback}><Ionicons name="home-outline" size={46} color="#8FA48B" /></View>}
            <View style={styles.imageCounter}><Text style={styles.imageCounterText}>{images.length ? `${imageIndex + 1} / ${images.length}` : 'Ảnh phòng'}</Text></View>
          </View>
          {images.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbnails}>{images.map((item, index) => {
            const thumb = resolveMediaUrl(item.imageUrl);
            return <Pressable key={item.id} onPress={() => setImageIndex(index)} style={[styles.thumbnail, imageIndex === index && styles.thumbnailActive]}>{thumb ? <Image source={{ uri: thumb }} style={styles.thumbnailImage} /> : null}</Pressable>;
          })}</ScrollView> : null}
          <View style={styles.mainInfo}>
            <View style={styles.status}><Text style={styles.statusText}>ĐANG CHO THUÊ</Text></View>
            <Text style={styles.title}>{room.title}</Text>
            <Text style={styles.price}>{formatCompactPrice(room.price)}</Text>
            <View style={styles.detailRow}>
              <View style={styles.infoChip}><Ionicons name="resize-outline" size={16} color={theme.colors.green} /><Text style={styles.infoText}>{room.area} m²</Text></View>
              <View style={styles.infoChip}><Ionicons name="eye-outline" size={16} color={theme.colors.green} /><Text style={styles.infoText}>{room.viewCount || 0} lượt xem</Text></View>
            </View>
            <View style={styles.addressLine}><Ionicons name="location-outline" size={17} color={theme.colors.green} /><Text style={styles.address}>{[room.address, room.ward, room.district, room.city].filter(Boolean).join(', ')}</Text></View>
            {user?.role === 'TENANT' && room.landlord?.id !== user.id ? <Pressable onPress={() => router.push({ pathname: '/request-contract/[roomId]', params: { roomId: room.id, rent: String(room.price), title: room.title } })} style={styles.requestButton}><Ionicons name="document-text-outline" size={17} color={theme.colors.green} /><Text style={styles.requestText}>Gửi yêu cầu thuê phòng</Text></Pressable> : null}
          </View>
          {room.amenities?.length ? <View style={styles.section}><Text style={styles.sectionTitle}>Tiện ích</Text><View style={styles.amenities}>{room.amenities.map((amenity) => <View key={amenity.id} style={styles.amenity}><Ionicons name="checkmark-circle" size={15} color={theme.colors.green} /><Text style={styles.amenityText}>{amenity.name}</Text></View>)}</View></View> : null}
          <View style={styles.section}><Text style={styles.sectionTitle}>Mô tả phòng</Text><Text style={styles.description}>{room.description?.trim() || 'Chủ nhà chưa thêm mô tả cho phòng này.'}</Text></View>
          <View style={styles.landlordCard}>
            <View style={styles.landlordAvatar}><Text style={styles.landlordInitial}>{room.landlord?.fullName?.[0]?.toUpperCase() || 'C'}</Text></View>
            <View style={{ flex: 1 }}><Text style={styles.landlordName}>{room.landlord?.fullName || 'Chủ nhà'}</Text><Text style={styles.landlordLabel}>Chủ nhà đăng tin</Text></View>
            <Ionicons name={room.landlord?.isIdentityVerified ? 'shield-checkmark' : 'shield-outline'} size={20} color={room.landlord?.isIdentityVerified ? theme.colors.green : '#A0AA9D'} />
          </View>
        </ScrollView>
        <View style={styles.bottomBar}>
          <View style={{ flex: 1 }}><Text style={styles.bottomLabel}>Giá thuê</Text><Text style={styles.bottomPrice}>{formatCompactPrice(room.price)}</Text></View>
          {canContact ? <>
            <Pressable onPress={contact} style={styles.phoneButton} accessibilityLabel="Gọi chủ nhà"><Ionicons name="call-outline" size={18} color={theme.colors.green} /></Pressable>
            <Pressable onPress={() => void startChat()} style={styles.contactButton}><Ionicons name="chatbubble-ellipses-outline" size={16} color="#FFFFFF" /><Text style={styles.contactText}>Nhắn tin</Text></Pressable>
          </> : <View style={styles.ownerBadge}><Ionicons name="checkmark-circle-outline" size={16} color={theme.colors.green} /><Text style={styles.ownerText}>Tin của bạn</Text></View>}
        </View>
      </> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  topbar: { height: 54, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topButton: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  topTitle: { color: theme.colors.ink, fontWeight: '800', fontSize: 14 },
  content: { paddingBottom: 22 },
  heroImage: { height: 270, backgroundColor: '#E6EEE3' },
  image: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  imageCounter: { position: 'absolute', right: 13, bottom: 13, borderRadius: 15, backgroundColor: '#17261FBF', paddingHorizontal: 11, paddingVertical: 6 },
  imageCounterText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  thumbnails: { paddingHorizontal: 17, paddingVertical: 10, gap: 8 },
  thumbnail: { width: 66, height: 52, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', backgroundColor: '#E3EAE0' },
  thumbnailActive: { borderColor: theme.colors.green },
  thumbnailImage: { width: '100%', height: '100%' },
  mainInfo: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 18, gap: 10 },
  status: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#E7F4EA', borderRadius: 12 },
  statusText: { color: theme.colors.green, fontWeight: '800', fontSize: 9, letterSpacing: 0.3 },
  title: { color: theme.colors.ink, fontWeight: '800', fontSize: 22, lineHeight: 29 },
  price: { color: theme.colors.green, fontSize: 19, fontWeight: '800' },
  detailRow: { flexDirection: 'row', gap: 9, marginTop: 1 },
  infoChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, backgroundColor: '#EAF2E8' },
  infoText: { color: '#59725A', fontSize: 11, fontWeight: '700' },
  addressLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 1 },
  address: { flex: 1, color: theme.colors.muted, fontSize: 12, lineHeight: 18 },
  requestButton: { minHeight: 44, marginTop: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: '#EAF2E8', borderRadius: 12 },
  requestText: { color: theme.colors.green, fontSize: 11, fontWeight: '800' },
  section: { marginHorizontal: 20, paddingTop: 15, paddingBottom: 17, borderTopWidth: 1, borderTopColor: theme.colors.line, gap: 11 },
  sectionTitle: { color: theme.colors.ink, fontSize: 15, fontWeight: '800' },
  amenities: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  amenity: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line },
  amenityText: { color: '#5C6F5B', fontSize: 11, fontWeight: '600' },
  description: { color: '#657464', fontSize: 13, lineHeight: 21 },
  landlordCard: { marginHorizontal: 20, marginTop: 3, marginBottom: 18, padding: 13, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line, flexDirection: 'row', alignItems: 'center', gap: 10 },
  landlordAvatar: { width: 43, height: 43, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.green },
  landlordInitial: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  landlordName: { color: theme.colors.ink, fontSize: 12, fontWeight: '800' },
  landlordLabel: { color: theme.colors.muted, fontSize: 10, marginTop: 3 },
  bottomBar: { minHeight: 69, paddingHorizontal: 17, paddingVertical: 9, gap: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: theme.colors.line },
  bottomLabel: { color: theme.colors.muted, fontSize: 9, marginBottom: 2 },
  bottomPrice: { color: theme.colors.green, fontWeight: '800', fontSize: 13 },
  phoneButton: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#EAF2E8' },
  contactButton: { minHeight: 45, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 15, borderRadius: 13, backgroundColor: theme.colors.green },
  contactText: { color: '#FFFFFF', fontWeight: '800', fontSize: 11 },
  ownerBadge: { minHeight: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 13, backgroundColor: '#EAF2E8' },
  ownerText: { color: theme.colors.green, fontSize: 11, fontWeight: '700' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { color: theme.colors.muted, fontSize: 12 },
  errorBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  errorText: { color: theme.colors.red, textAlign: 'center', fontSize: 13 },
  backText: { color: theme.colors.green, fontWeight: '700' },
});
