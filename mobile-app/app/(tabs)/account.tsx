import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { PageHeading, Screen } from '@/src/components/Screen';
import { useAuth } from '@/src/auth/AuthContext';
import { theme } from '@/src/theme';

export default function AccountScreen() {
  const { user, isLoading, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  const logout = () => Alert.alert('Đăng xuất tài khoản?', 'Bạn có thể đăng nhập lại bất cứ lúc nào.', [
    { text: 'Ở lại', style: 'cancel' },
    { text: 'Đăng xuất', style: 'destructive', onPress: async () => {
      setSigningOut(true);
      try { await signOut(); } catch { /* Local session is cleared even if the server is offline. */ }
      finally { setSigningOut(false); }
    } },
  ]);

  return (
    <Screen contentStyle={styles.screen}>
      <PageHeading eyebrow="TÀI KHOẢN" title="Không gian của bạn" subtitle="Quản lý hồ sơ và những tin đăng đã lưu." />
      {isLoading ? <View style={styles.loading}><ActivityIndicator color={theme.colors.green} /></View> : null}
      {!isLoading && !user ? (
        <View style={styles.guestCard}>
          <View style={styles.guestIcon}><Ionicons name="person-outline" size={25} color={theme.colors.green} /></View>
          <Text style={styles.guestTitle}>Chào mừng đến SmartRental</Text>
          <Text style={styles.guestCopy}>Đăng nhập để lưu phòng yêu thích, trò chuyện và quản lý tài khoản.</Text>
          <Pressable onPress={() => router.push('/login')} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Đăng nhập</Text></Pressable>
          <Pressable onPress={() => router.push('/register')} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Tạo tài khoản mới</Text></Pressable>
        </View>
      ) : null}
      {user ? <>
        <View style={styles.profileCard}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{user.fullName?.trim()?.[0]?.toUpperCase() || 'S'}</Text></View>
          <View style={styles.profileBody}>
            <Text style={styles.name}>{user.fullName}</Text>
            <Text style={styles.email}>{user.email}</Text>
            <View style={styles.roleTag}><Text style={styles.roleText}>{user.role === 'LANDLORD' ? 'Chủ nhà' : user.role === 'ADMIN' ? 'Quản trị viên' : 'Người thuê'}</Text></View>
          </View>
          <Ionicons name="checkmark-circle" size={22} color={user.isIdentityVerified ? theme.colors.green : '#B5BEB2'} />
        </View>
        <View style={styles.verificationCard}>
          <View style={styles.verifyIcon}><Ionicons name={user.isIdentityVerified ? 'shield-checkmark' : 'shield-outline'} size={20} color={user.isIdentityVerified ? theme.colors.green : theme.colors.orange} /></View>
          <View style={{ flex: 1 }}><Text style={styles.verifyTitle}>{user.isIdentityVerified ? 'Danh tính đã xác thực' : 'Hoàn thiện xác thực danh tính'}</Text><Text style={styles.verifyCopy}>{user.isIdentityVerified ? 'Tài khoản của bạn đã hoàn thành eKYC.' : 'Xác thực giúp chủ nhà và người thuê an tâm hơn.'}</Text></View>
        </View>
        {user.role === 'LANDLORD' || user.role === 'ADMIN' ? <Pressable onPress={() => router.push('/post-room')} style={styles.actionCard}>
          <View style={[styles.actionIcon, { backgroundColor: '#E8F3EA' }]}><Ionicons name="add-circle-outline" size={21} color={theme.colors.green} /></View>
          <View style={{ flex: 1 }}><Text style={styles.actionTitle}>Đăng tin phòng trọ</Text><Text style={styles.actionCopy}>Chia sẻ phòng đang cho thuê</Text></View>
          <Ionicons name="chevron-forward" size={18} color="#829082" />
        </Pressable> : null}
        {user.role === 'LANDLORD' || user.role === 'ADMIN' ? <Pressable onPress={() => router.push('/my-rooms')} style={styles.actionCard}>
          <View style={[styles.actionIcon, { backgroundColor: '#EAF0F8' }]}><Ionicons name="business-outline" size={20} color="#61759B" /></View>
          <View style={{ flex: 1 }}><Text style={styles.actionTitle}>Tin đăng của tôi</Text><Text style={styles.actionCopy}>Theo dõi trạng thái kiểm duyệt</Text></View>
          <Ionicons name="chevron-forward" size={18} color="#829082" />
        </Pressable> : null}
        <Pressable onPress={() => router.push('/favorites')} style={styles.actionCard}>
          <View style={[styles.actionIcon, { backgroundColor: '#FBEEEC' }]}><Ionicons name="heart-outline" size={20} color="#B65B50" /></View>
          <View style={{ flex: 1 }}><Text style={styles.actionTitle}>Phòng đã lưu</Text><Text style={styles.actionCopy}>Xem lại những nơi bạn quan tâm</Text></View>
          <Ionicons name="chevron-forward" size={18} color="#829082" />
        </Pressable>
        <Pressable onPress={() => router.push('/search')} style={styles.actionCard}>
          <View style={[styles.actionIcon, { backgroundColor: '#EEF1F8' }]}><Ionicons name="sparkles-outline" size={20} color="#61759B" /></View>
          <View style={{ flex: 1 }}><Text style={styles.actionTitle}>Tìm phòng bằng AI</Text><Text style={styles.actionCopy}>Tìm theo nhu cầu của bạn</Text></View>
          <Ionicons name="chevron-forward" size={18} color="#829082" />
        </Pressable>
        <Pressable onPress={() => router.push('/contracts')} style={styles.actionCard}>
          <View style={[styles.actionIcon, { backgroundColor: '#F2EFE5' }]}><Ionicons name="document-text-outline" size={20} color="#8B7443" /></View>
          <View style={{ flex: 1 }}><Text style={styles.actionTitle}>Hợp đồng thuê</Text><Text style={styles.actionCopy}>Theo dõi yêu cầu và hợp đồng</Text></View>
          <Ionicons name="chevron-forward" size={18} color="#829082" />
        </Pressable>
        <Pressable disabled={signingOut} onPress={logout} style={styles.logoutButton}>
          {signingOut ? <ActivityIndicator color={theme.colors.red} /> : <><Ionicons name="log-out-outline" size={18} color={theme.colors.red} /><Text style={styles.logoutText}>Đăng xuất</Text></>}
        </Pressable>
      </> : null}
      <Text style={styles.version}>SmartRental Mobile · Đồ án tốt nghiệp</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 14, gap: 14 },
  loading: { padding: 30, alignItems: 'center' },
  guestCard: { alignItems: 'center', padding: 24, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line, gap: 11 },
  guestIcon: { width: 56, height: 56, borderRadius: 18, backgroundColor: theme.colors.greenSoft, alignItems: 'center', justifyContent: 'center' },
  guestTitle: { color: theme.colors.ink, fontWeight: '800', fontSize: 18 },
  guestCopy: { color: theme.colors.muted, textAlign: 'center', fontSize: 12, lineHeight: 19 },
  primaryButton: { minHeight: 46, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', marginTop: 4, backgroundColor: theme.colors.green, borderRadius: 12 },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  secondaryButton: { padding: 8 },
  secondaryButtonText: { color: theme.colors.green, fontWeight: '700', fontSize: 12 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 19, borderWidth: 1, borderColor: '#DCE7D8', backgroundColor: '#FFFFFF' },
  avatar: { width: 56, height: 56, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.green },
  avatarText: { color: '#FFFFFF', fontSize: 23, fontWeight: '800' },
  profileBody: { flex: 1, gap: 4 },
  name: { color: theme.colors.ink, fontWeight: '800', fontSize: 15 },
  email: { color: theme.colors.muted, fontSize: 11 },
  roleTag: { alignSelf: 'flex-start', borderRadius: 12, backgroundColor: theme.colors.greenSoft, paddingHorizontal: 8, paddingVertical: 4, marginTop: 2 },
  roleText: { color: theme.colors.green, fontSize: 10, fontWeight: '700' },
  verificationCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 16, backgroundColor: '#FFF7E9', borderWidth: 1, borderColor: '#F2E5C9' },
  verifyIcon: { width: 37, height: 37, borderRadius: 13, backgroundColor: '#FCECCD', alignItems: 'center', justifyContent: 'center' },
  verifyTitle: { color: theme.colors.ink, fontSize: 12, fontWeight: '800', marginBottom: 3 },
  verifyCopy: { color: theme.colors.muted, fontSize: 10, lineHeight: 15 },
  actionCard: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.line },
  actionIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  actionTitle: { color: theme.colors.ink, fontWeight: '700', fontSize: 12 },
  actionCopy: { color: theme.colors.muted, fontSize: 10, marginTop: 3 },
  logoutButton: { minHeight: 47, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7, borderRadius: 13, backgroundColor: '#FCEFED', marginTop: 3 },
  logoutText: { color: theme.colors.red, fontWeight: '800', fontSize: 12 },
  version: { textAlign: 'center', color: '#99A499', fontSize: 10, marginTop: 5 },
});
