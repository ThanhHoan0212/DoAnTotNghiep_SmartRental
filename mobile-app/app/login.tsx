import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthContext';
import { theme } from '@/src/theme';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) { Alert.alert('Thiếu thông tin', 'Nhập email và mật khẩu để tiếp tục.'); return; }
    setBusy(true);
    try { await signIn(email.trim(), password); router.replace('/(tabs)'); }
    catch (error) { Alert.alert('Đăng nhập chưa thành công', error instanceof Error ? error.message : 'Kiểm tra lại email và mật khẩu.'); }
    finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={19} color={theme.colors.ink} /><Text style={styles.backText}>Quay lại</Text></Pressable>
          <View style={styles.brandMark}><Ionicons name="business" size={23} color="#fff" /></View>
          <Text style={styles.eyebrow}>CHÀO MỪNG TRỞ LẠI</Text>
          <Text style={styles.title}>Đăng nhập</Text>
          <Text style={styles.subtitle}>Tiếp tục tìm nơi ở phù hợp với bạn.</Text>

          <View style={styles.form}>
            <Text style={styles.label}>Email</Text>
            <View style={styles.inputWrap}><Ionicons name="mail-outline" size={18} color="#829082" /><TextInput value={email} onChangeText={setEmail} style={styles.input} placeholder="ten@email.com" placeholderTextColor="#A1AAA1" keyboardType="email-address" autoCapitalize="none" autoComplete="email" returnKeyType="next" /></View>
            <Text style={styles.label}>Mật khẩu</Text>
            <View style={styles.inputWrap}><Ionicons name="lock-closed-outline" size={18} color="#829082" /><TextInput value={password} onChangeText={setPassword} style={styles.input} placeholder="Nhập mật khẩu" placeholderTextColor="#A1AAA1" secureTextEntry={!showPassword} autoComplete="password" returnKeyType="done" onSubmitEditing={() => void submit()} /><Pressable onPress={() => setShowPassword((value) => !value)} accessibilityLabel={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}><Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color="#829082" /></Pressable></View>
            <Pressable onPress={() => void submit()} disabled={busy} style={[styles.submit, busy && { opacity: 0.7 }]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Đăng nhập</Text>}</Pressable>
          </View>

          <View style={styles.footer}><Text style={styles.footerText}>Chưa có tài khoản?</Text><Pressable onPress={() => router.push('/register')}><Text style={styles.footerLink}> Đăng ký</Text></Pressable></View>
          <View style={styles.note}><Ionicons name="shield-checkmark-outline" size={17} color={theme.colors.green} /><Text style={styles.noteText}>Thông tin đăng nhập được bảo vệ an toàn trên thiết bị.</Text></View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  content: { flexGrow: 1, padding: 24, paddingTop: 12, paddingBottom: 32 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 35, alignSelf: 'flex-start' },
  backText: { color: theme.colors.ink, fontSize: 12, fontWeight: '600' },
  brandMark: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.green, borderRadius: 16, marginBottom: 21 },
  eyebrow: { color: '#789171', fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8 },
  title: { color: theme.colors.ink, fontSize: 31, fontWeight: '800', letterSpacing: -0.8 },
  subtitle: { color: theme.colors.muted, fontSize: 13, marginTop: 7 },
  form: { gap: 10, marginTop: 28 },
  label: { color: '#536751', fontSize: 12, fontWeight: '700', marginTop: 4 },
  inputWrap: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 13, backgroundColor: '#FFFFFF', borderRadius: 13, borderWidth: 1, borderColor: theme.colors.line },
  input: { flex: 1, color: theme.colors.ink, fontSize: 13, paddingVertical: 11 },
  submit: { minHeight: 50, alignItems: 'center', justifyContent: 'center', marginTop: 9, borderRadius: 13, backgroundColor: theme.colors.green },
  submitText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 22 },
  footerText: { color: theme.colors.muted, fontSize: 12 },
  footerLink: { color: theme.colors.green, fontWeight: '800', fontSize: 12 },
  note: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 'auto', paddingTop: 42 },
  noteText: { color: '#7F8E7E', fontSize: 10 },
});
