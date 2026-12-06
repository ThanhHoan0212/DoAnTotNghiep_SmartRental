import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/src/auth/AuthContext';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F5F7F2' } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="login" options={{ presentation: 'modal' }} />
          <Stack.Screen name="register" options={{ presentation: 'modal' }} />
          <Stack.Screen name="rooms/[id]" />
          <Stack.Screen name="chat/[id]" />
          <Stack.Screen name="contracts" />
          <Stack.Screen name="my-rooms" />
          <Stack.Screen name="request-contract/[roomId]" />
          <Stack.Screen name="post-room" />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
