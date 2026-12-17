import { lazy, Suspense, useState } from 'react';
import { Route, Routes } from "react-router-dom";

import Header from "./components/Header";

import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";

import ChatbotWidget from "./components/ChatbotWidget";

import SiteFooter from "./components/SiteFooter";

const ChatPage = lazy(() => import('./pages/ChatPage'));
const HomePage = lazy(() => import('./pages/HomePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const PostRoomPage = lazy(() => import('./pages/PostRoomPage'));
const MyRoomsPage = lazy(() => import('./pages/MyRoomsPage'));
const RoomDetailPage = lazy(() => import('./pages/RoomDetailPage'));
const RoomsPage = lazy(() => import('./pages/RoomsPage'));
const FavoritesPage = lazy(() => import('./pages/FavoritesPage'));
const ContractsPage = lazy(() => import('./pages/ContractsPage'));
const ContractDetailPage = lazy(() => import('./pages/ContractDetailPage'));
const InvoicesPage = lazy(() => import('./pages/InvoicesPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const EkycPage = lazy(() => import('./pages/EkycPage'));
const VnpayReturnPage = lazy(() => import('./pages/VnpayReturnPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const SupportResultsPage = lazy(() => import('./pages/SupportResultsPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function App() {
  const [assistantSlot, setAssistantSlot] = useState<HTMLDivElement | null>(null);
  return (
    <AuthProvider>
      <a className="skip-link" href="#main-content">Đến nội dung chính</a>
      <Header />

      <div id="main-content" className="site-main" tabIndex={-1}>
      <Suspense fallback={<main className="page"><div className="container page-loading" role="status" aria-live="polite"><span className="page-loading-indicator" aria-hidden="true" />Đang tải trang…</div></main>}>
      <Routes>
        <Route path="/my-rooms" element={<ProtectedRoute allowedRoles={['LANDLORD', 'ADMIN']}><MyRoomsPage assistantSlot={setAssistantSlot} /></ProtectedRoute>} />
        <Route path="/chat" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
        <Route path="/admin/*" element={<ProtectedRoute allowedRoles={['ADMIN']}><AdminPage /></ProtectedRoute>} />
        <Route path="/support" element={<ProtectedRoute><SupportResultsPage /></ProtectedRoute>} />
        <Route path="/" element={<HomePage assistantSlot={setAssistantSlot} />} />
        <Route path="/rooms" element={<RoomsPage assistantSlot={setAssistantSlot} />} />
        <Route path="/rooms/:id" element={<RoomDetailPage assistantSlot={setAssistantSlot} />} />
        <Route path="/payment/vnpay-return" element={<ProtectedRoute><VnpayReturnPage /></ProtectedRoute>} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ekyc"
          element={
            <ProtectedRoute>
              <EkycPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/favorites"
          element={
            <ProtectedRoute>
              <FavoritesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contracts"
          element={
            <ProtectedRoute>
              <ContractsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contracts/:id"
          element={
            <ProtectedRoute>
              <ContractDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/invoices"
          element={
            <ProtectedRoute>
              <InvoicesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/post-room"
          element={
            <ProtectedRoute allowedRoles={['LANDLORD', 'ADMIN']}>
              <PostRoomPage assistantSlot={setAssistantSlot} />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
      </div>

      <SiteFooter />
      <ChatbotWidget launcherSlot={assistantSlot} />
    </AuthProvider>
  );
}

export default App;
