import { useAppDialog } from '../context/appDialogContext';
import React, { useCallback, useState, useEffect, useRef } from 'react';
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  FileText,
  CreditCard,
  Smile,
  Check,
  Lock,
  VideoOff,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ekycService } from '../services/ekycService';
import { ApiError } from '../services/api';
import type { EkycVerificationResponse, EkycPersonalInfo, EkycStatusResponse } from '../types/ekyc';

export default function EkycPage() {
  const { showNotice } = useAppDialog();
  const { user, refreshUser, isLoading: isAuthLoading } = useAuth();

  // Trạng thái định danh eKYC hiện tại của tài khoản
  const [ekycStatus, setEkycStatus] = useState<EkycStatusResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState<boolean>(true);
  const [isReverifying, setIsReverifying] = useState<boolean>(false);

  // Wizard state: 1 (Info) | 2 (CCCD Camera) | 3 (Selfie Camera) | 4 (Result)
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);

  // Bước 1: Thông tin cá nhân
  const [personalInfo, setPersonalInfo] = useState<EkycPersonalInfo>({
    fullName: user?.fullName || '',
    idCardNumber: user?.idCardNumber || '',
    dob: '2000-01-01',
    gender: 'Nam',
    hometown: 'Thành phố Hồ Chí Minh',
    address: 'Quận 1, Thành phố Hồ Chí Minh',
    phone: user?.phone || '',
  });
  const [infoError, setInfoError] = useState<string | null>(null);

  // Bước 2: Chụp CCCD (mặt trước & mặt sau)
  const [cccdSubStep, setCccdSubStep] = useState<'front' | 'back'>('front');
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState<string | null>(null);
  const [backPreview, setBackPreview] = useState<string | null>(null);

  // Bước 3: Xác thực khuôn mặt Selfie
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);

  // Camera stream controls
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraRequest = useRef(0);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Trạng thái gọi AI & Kết quả
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processingStage, setProcessingStage] = useState<string>('');
  const [result, setResult] = useState<EkycVerificationResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [providerUnavailable, setProviderUnavailable] = useState(false);

  // Tải trạng thái eKYC hiện tại của tài khoản khi vào trang
  useEffect(() => {
    let isMounted = true;
    const fetchStatus = async () => {
      try {
        setIsLoadingStatus(true);
        const [status] = await Promise.all([
          ekycService.getEkycStatus().catch(() => null),
          refreshUser().catch(() => null),
        ]);
        if (isMounted && status) {
          setEkycStatus(status);
        }
      } catch (err) {
        console.warn('Không thể lấy trạng thái eKYC:', err);
      } finally {
        if (isMounted) {
          setIsLoadingStatus(false);
        }
      }
    };

    fetchStatus();

    return () => {
      isMounted = false;
    };
  }, []);

  // Đồng bộ thông tin cá nhân khi user hoặc ekycStatus cập nhật
  useEffect(() => {
    if (user || ekycStatus) {
      setPersonalInfo((prev) => ({
        ...prev,
        fullName: prev.fullName || ekycStatus?.idCardName || user?.idCardName || user?.fullName || '',
        idCardNumber: prev.idCardNumber || user?.idCardNumber || '',
        phone: prev.phone || user?.phone || '',
      }));
    }
  }, [user, ekycStatus]);

  useEffect(() => () => { if (frontPreview) URL.revokeObjectURL(frontPreview); }, [frontPreview]);
  useEffect(() => () => { if (backPreview) URL.revokeObjectURL(backPreview); }, [backPreview]);
  useEffect(() => () => { if (selfiePreview) URL.revokeObjectURL(selfiePreview); }, [selfiePreview]);

  const stopCamera = useCallback(() => {
    cameraRequest.current += 1;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setIsCameraActive(false);
  }, []);

  const startCamera = useCallback(async (facingMode: 'user' | 'environment') => {
    stopCamera();
    const request = cameraRequest.current;
    setCameraError(null);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Trình duyệt không hỗ trợ truy cập camera trực tiếp.');
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      const video = videoRef.current;
      if (request !== cameraRequest.current || !video) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();
      if (request !== cameraRequest.current) return;
      setIsCameraActive(true);
      stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        if (request !== cameraRequest.current) return;
        stopCamera();
        setCameraError('Kết nối camera đã bị ngắt. Vui lòng thử kết nối lại.');
      }, { once: true }));
    } catch (err: unknown) {
      if (request !== cameraRequest.current) return;
      stopCamera();
      console.warn('Không thể truy cập camera:', err);
      const name = err instanceof Error ? err.name : '';
      setCameraError(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'Quyền truy cập Camera bị từ chối. Vui lòng cấp quyền Camera trên trình duyệt để chụp ảnh.'
          : name === 'NotFoundError'
            ? 'Thiết bị chưa có camera khả dụng.'
            : name === 'NotReadableError' || name === 'AbortError'
              ? 'Chưa mở được camera. Kiểm tra xem ứng dụng khác có đang sử dụng camera không.'
              : 'Chưa phát được hình ảnh từ camera. Vui lòng thử kết nối lại.'
      );
    }
  }, [stopCamera]);

  const cameraMode = currentStep === 2 ? 'environment' : currentStep === 3 ? 'user' : null;
  useEffect(() => {
    if (!cameraMode) return;
    void startCamera(cameraMode);
    return stopCamera;
  }, [cameraMode, startCamera, stopCamera]);

  // Hàm chụp ảnh từ video stream chuyển sang File
  const capturePhoto = (filename: string): Promise<{ file: File; preview: string }> => {
    return new Promise((resolve, reject) => {
      if (!videoRef.current || !canvasRef.current) {
        reject(new Error('Video stream chưa sẵn sàng'));
        return;
      }

      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video.videoWidth || !video.videoHeight || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        reject(new Error('Camera đang chuẩn bị hình ảnh. Vui lòng thử lại.'));
        return;
      }
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Không thể khởi tạo canvas 2D'));
        return;
      }

      // Vẽ frame từ video vào canvas
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Chuyển đổi ảnh thất bại'));
            return;
          }
          const file = new File([blob], filename, { type: 'image/jpeg' });
          const preview = URL.createObjectURL(blob);
          resolve({ file, preview });
        },
        'image/jpeg',
        0.95
      );
    });
  };

  // Xử lý chụp ảnh mặt trước CCCD
  const handleCaptureFront = async () => {
    try {
      if (!isCameraActive) {
        void showNotice({ title: 'Chưa mở được camera', message: 'Vui lòng cấp quyền truy cập camera trên trình duyệt để chụp ảnh.', tone: 'error' });
        return;
      }
      const captured = await capturePhoto('cccd_front.jpg');
      setFrontFile(captured.file);
      setFrontPreview(captured.preview);
    } catch (err) {
      void showNotice({ title: 'Chưa chụp được ảnh', message: err instanceof Error ? err.message : 'Vui lòng thử lại.', tone: 'error' });
    }
  };

  // Xử lý chụp ảnh mặt sau CCCD
  const handleCaptureBack = async () => {
    try {
      if (!isCameraActive) {
        void showNotice({ title: 'Chưa mở được camera', message: 'Vui lòng cấp quyền truy cập camera trên trình duyệt để chụp ảnh.', tone: 'error' });
        return;
      }
      const captured = await capturePhoto('cccd_back.jpg');
      setBackFile(captured.file);
      setBackPreview(captured.preview);
    } catch (err) {
      void showNotice({ title: 'Chưa chụp được ảnh', message: err instanceof Error ? err.message : 'Vui lòng thử lại.', tone: 'error' });
    }
  };

  // Xử lý chụp ảnh chân dung Selfie
  const handleCaptureSelfie = async () => {
    try {
      if (!isCameraActive) {
        void showNotice({ title: 'Chưa mở được camera', message: 'Vui lòng cấp quyền truy cập camera trên trình duyệt để chụp ảnh chân dung.', tone: 'error' });
        return;
      }
      const captured = await capturePhoto('selfie.jpg');
      setSelfieFile(captured.file);
      setSelfiePreview(captured.preview);
    } catch (err) {
      void showNotice({ title: 'Chưa chụp được ảnh', message: err instanceof Error ? err.message : 'Vui lòng thử lại.', tone: 'error' });
    }
  };

  // Xử lý hoàn tất Bước 1 và chuyển sang Bước 2
  const handleStep1Submit = (e: React.FormEvent) => {
    e.preventDefault();
    setInfoError(null);

    if (!personalInfo.fullName.trim()) {
      setInfoError('Vui lòng nhập họ và tên đầy đủ theo CCCD.');
      return;
    }
    if (!personalInfo.idCardNumber.trim() || !/^\d{9,12}$/.test(personalInfo.idCardNumber.trim())) {
      setInfoError('Số Căn cước công dân phải là dãy gồm 9 hoặc 12 chữ số.');
      return;
    }
    if (!personalInfo.dob) {
      setInfoError('Vui lòng chọn ngày tháng năm sinh.');
      return;
    }
    if (!personalInfo.address.trim()) {
      setInfoError('Vui lòng nhập địa chỉ thường trú.');
      return;
    }

    setCurrentStep(2);
  };

  // Xử lý gửi toàn bộ dữ liệu đi xác thực AI (VNPT eKYC)
  const handleFinalVerify = async () => {
    setErrorMessage(null);
    setProviderUnavailable(false);

    if (!frontFile || !backFile || !selfieFile) {
      setErrorMessage('Vui lòng hoàn tất chụp ảnh trực tiếp cả 3 ảnh: CCCD mặt trước, CCCD mặt sau và ảnh Selfie.');
      return;
    }

    try {
      stopCamera();
      setIsProcessing(true);

      // Mô phỏng hiệu ứng quét AI từng giai đoạn trực quan
      setProcessingStage('Đang kết nối hạ tầng VNPT eKYC và truyền dữ liệu mã hóa...');
      await new Promise((r) => setTimeout(r, 600));

      setProcessingStage('Đang bóc tách thông tin thẻ Căn cước công dân (VNPT AI OCR)...');
      await new Promise((r) => setTimeout(r, 700));

      setProcessingStage('Đang so khớp vector khuôn mặt CCCD với ảnh Selfie (VNPT Face Compare)...');
      const res = await ekycService.verifyEkyc(
        frontFile,
        backFile,
        selfieFile,
        personalInfo
      );

      setProcessingStage('Đang đối chiếu thông tin người dùng và cấp chứng nhận eKYC...');
      await new Promise((r) => setTimeout(r, 400));

      setResult(res);
      await refreshUser();
      const freshStatus = await ekycService.getEkycStatus().catch(() => null);
      if (freshStatus) {
        setEkycStatus(freshStatus);
      }
      setCurrentStep(4);
    } catch (err: unknown) {
      setProviderUnavailable(err instanceof ApiError && err.status === 503);
      setErrorMessage(err instanceof Error && err.message
        ? err.message
        : 'Chưa thể hoàn tất xác thực eKYC. Vui lòng thử lại.');
      setCurrentStep(4);
    } finally {
      setIsProcessing(false);
    }
  };

  // Thiết lập lại để thử lại quy trình
  const handleResetFlow = () => {
    setResult(null);
    setErrorMessage(null);
    setProviderUnavailable(false);
    setFrontFile(null);
    setBackFile(null);
    setSelfieFile(null);
    setFrontPreview(null);
    setBackPreview(null);
    setSelfiePreview(null);
    setCccdSubStep('front');
    setCurrentStep(1);
    setIsReverifying(true);
  };

  const isAlreadyVerified =
    Boolean(user?.isIdentityVerified || ekycStatus?.isIdentityVerified) &&
    !isReverifying &&
    !result;

  const verifiedName =
    ekycStatus?.idCardName ||
    user?.idCardName ||
    user?.fullName ||
    'Người dùng SmartRental';

  const verifiedIdCardNumber =
    ekycStatus?.idCardNumberMasked ||
    user?.idCardNumber ||
    '079******888';

  const verifiedDateStr = ekycStatus?.verifiedAt || user?.ekycVerifiedAt;
  const formattedVerifiedDate = verifiedDateStr
    ? new Date(verifiedDateStr).toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Hôm nay';

  if (isLoadingStatus) {
    return (
      <main className="page ekyc-page" style={{ padding: '60px 0', minHeight: '85vh', background: '#f5f7f4' }}>
        <div
          className="container"
          style={{
            maxWidth: '520px',
            margin: '0 auto',
            textAlign: 'center',
            background: '#ffffff',
            padding: '48px 24px',
            borderRadius: '16px',
            border: '1px solid #dde5dc',
            boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: '#ecfdf5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px auto',
            }}
          >
            <RefreshCw size={28} color="#167c5a" style={{ animation: 'spin 1.5s linear infinite' }} />
          </div>
          <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#233c2e', marginBottom: '6px' }}>
            Đang kiểm tra hồ sơ eKYC...
          </h3>
          <p style={{ color: '#738174', fontSize: '14px', margin: 0 }}>
            Hệ thống đang tải dữ liệu định danh của bạn, vui lòng đợi trong giây lát.
          </p>
        </div>
      </main>
    );
  }

  if (!user && !isAuthLoading) {
    return (
      <main className="page ekyc-page" style={{ padding: '60px 0', minHeight: '85vh', background: '#f5f7f4' }}>
        <div
          className="container"
          style={{
            maxWidth: '520px',
            margin: '0 auto',
            textAlign: 'center',
            background: '#ffffff',
            padding: '48px 24px',
            borderRadius: '16px',
            border: '1px solid #dde5dc',
            boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: '#f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px auto',
            }}
          >
            <Lock size={28} color="#738174" />
          </div>
          <h3 style={{ fontSize: '20px', fontWeight: 700, color: '#233c2e', marginBottom: '8px' }}>
            Yêu Cầu Đăng Nhập
          </h3>
          <p style={{ color: '#738174', fontSize: '14px', marginBottom: '24px' }}>
            Vui lòng đăng nhập tài khoản để thực hiện định danh điện tử hoặc xem chứng chỉ eKYC đã xác thực.
          </p>
          <Link to="/login" className="btn btn-primary" style={{ padding: '10px 24px' }}>
            Đăng nhập ngay
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="page ekyc-page" style={{ padding: '40px 0', minHeight: '85vh', background: '#f5f7f4' }}>
      {/* Canvas ẩn phục vụ chụp frame từ video */}
      <canvas ref={canvasRef} style={{ display: 'none' }} />

      <div className="container" style={{ maxWidth: '860px', margin: '0 auto' }}>
        {isAlreadyVerified ? (
          /* MÀN HÌNH CHỨNG NHẬN ĐÃ XÁC THỰC THÀNH CÔNG */
          <div
            style={{
              background: '#ffffff',
              padding: '40px 32px',
              borderRadius: '20px',
              border: '1px solid #dde5dc',
              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.01)',
            }}
          >
            {/* Tiêu đề & Huy hiệu chứng nhận */}
            <div style={{ textAlign: 'center', marginBottom: '32px' }}>
              <div
                style={{
                  width: '80px',
                  height: '80px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%)',
                  color: '#15803d',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 18px auto',
                  boxShadow: '0 8px 16px rgba(22, 124, 90, 0.15)',
                }}
              >
                <ShieldCheck size={48} strokeWidth={2.2} />
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: '#ecfdf5',
                  color: '#059669',
                  padding: '6px 16px',
                  borderRadius: '20px',
                  fontSize: '13px',
                  fontWeight: 700,
                  marginBottom: '12px',
                  border: '1px solid #a7f3d0',
                }}
              >
                <Sparkles size={16} />
                <span>HỒ SƠ ĐÃ ĐỊNH DANH ĐIỆN TỬ eKYC THÀNH CÔNG</span>
              </div>

              <h1 style={{ fontSize: '26px', fontWeight: 800, color: '#233c2e', margin: '4px 0 8px 0' }}>
                Danh tính đã được xác minh
              </h1>
              <p style={{ color: '#738174', fontSize: '15px', maxWidth: '600px', margin: '0 auto' }}>
                Hồ sơ Căn cước công dân và sinh trắc học khuôn mặt của bạn đã được đối soát qua công nghệ{' '}
                <strong>VNPT AI</strong> và được cấp chứng chỉ người dùng thật trên SmartRental.
              </p>
            </div>

            {/* Khung số liệu tin cậy */}
            <div
              style={{
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: '16px',
                padding: '24px',
                marginBottom: '28px',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '20px',
                textAlign: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: '13px', color: '#166534', fontWeight: 600, marginBottom: '4px' }}>
                  Đối chiếu khuôn mặt
                </div>
                <div style={{ fontSize: '36px', fontWeight: 800, color: '#15803d', lineHeight: 1.1 }}>
                  Đã đối chiếu
                </div>
                <div style={{ fontSize: '12px', color: '#15803d', fontWeight: 700, marginTop: '4px' }}>
                  Ảnh chân dung đã được đối chiếu
                </div>
              </div>

              <div style={{ borderLeft: '1px solid #bbf7d0', paddingLeft: '10px' }}>
                <div style={{ fontSize: '13px', color: '#166534', fontWeight: 600, marginBottom: '4px' }}>
                  Trạng thái xác thực
                </div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '18px',
                    fontWeight: 800,
                    color: '#15803d',
                    marginTop: '6px',
                  }}
                >
                  <CheckCircle2 size={20} />
                  <span>ĐÃ ĐƯỢC CHỨNG NHẬN</span>
                </div>
                <div style={{ fontSize: '12px', color: '#738174', marginTop: '4px' }}>
                  Gắn huy hiệu tích xanh uy tín
                </div>
              </div>

              <div style={{ borderLeft: '1px solid #bbf7d0', paddingLeft: '10px' }}>
                <div style={{ fontSize: '13px', color: '#166534', fontWeight: 600, marginBottom: '4px' }}>
                  Thời điểm cấp chứng chỉ
                </div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#233c2e', marginTop: '8px' }}>
                  {formattedVerifiedDate}
                </div>
                <div style={{ fontSize: '12px', color: '#738174', marginTop: '4px' }}>
                  Công nghệ: VNPT eKYC IDG
                </div>
              </div>
            </div>

            {/* Bảng chi tiết thông tin định danh */}
            <div style={{ marginBottom: '28px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#233c2e', marginBottom: '12px' }}>
                Thông tin danh tính đã được kiểm định:
              </h3>
              <div
                style={{
                  border: '1px solid #dde5dc',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  fontSize: '14px',
                }}
              >
                <div className="sr-details-grid" style={{ display: 'grid', gridTemplateColumns: '200px 1fr',
                    padding: '14px 18px',
                    background: '#f5f7f4',
                    borderBottom: '1px solid #dde5dc',
                  }}
                >
                  <strong style={{ color: '#475569' }}>Họ và tên chủ thẻ:</strong>
                  <span style={{ fontWeight: 700, color: '#233c2e' }}>{verifiedName}</span>
                </div>
                <div className="sr-details-grid" style={{ display: 'grid', gridTemplateColumns: '200px 1fr',
                    padding: '14px 18px',
                    background: '#ffffff',
                    borderBottom: '1px solid #dde5dc',
                  }}
                >
                  <strong style={{ color: '#475569' }}>Số thẻ CCCD:</strong>
                  <span style={{ fontWeight: 700, color: '#233c2e', letterSpacing: '1px' }}>
                    {verifiedIdCardNumber}
                  </span>
                </div>
                <div className="sr-details-grid" style={{ display: 'grid', gridTemplateColumns: '200px 1fr',
                    padding: '14px 18px',
                    background: '#f5f7f4',
                    borderBottom: '1px solid #dde5dc',
                  }}
                >
                  <strong style={{ color: '#475569' }}>Phương thức bảo mật:</strong>
                  <span style={{ color: '#233c2e' }}>
                    VNPT eKYC
                  </span>
                </div>
                <div className="sr-details-grid" style={{ display: 'grid', gridTemplateColumns: '200px 1fr',
                    padding: '14px 18px',
                    background: '#ffffff',
                  }}
                >
                  <strong style={{ color: '#475569' }}>Tình trạng liên kết:</strong>
                  <span style={{ color: '#16a34a', fontWeight: 600 }}>
                    ✓ Đã liên kết cố định với tài khoản SmartRental
                  </span>
                </div>
              </div>
            </div>

            {/* Quyền lợi đã mở khóa */}
            <div
              style={{
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                borderRadius: '12px',
                padding: '20px',
                marginBottom: '32px',
              }}
            >
              <div style={{ fontWeight: 700, color: '#065f46', fontSize: '15px', marginBottom: '8px' }}>
                Toàn bộ đặc quyền thành viên đã được kích hoạt:
              </div>
              <ul style={{ margin: 0, paddingLeft: '22px', color: '#047857', fontSize: '14px', lineHeight: 1.7 }}>
                <li>
                  <strong>Đăng tin cho thuê:</strong> Được phép đăng tải và quản lý danh sách phòng trọ cho thuê
                  trên toàn hệ thống mà không bị giới hạn.
                </li>
                <li>
                  <strong>Hợp đồng & Đặt cọc an toàn:</strong> Đủ điều kiện tạo và ký kết hợp đồng điện tử có tính
                  pháp lý bảo vệ quyền lợi hai bên.
                </li>
                <li>
                  <strong>Huy hiệu Tích Xanh Uy Tín:</strong> Hiển thị công khai biểu tượng <em>✓ eKYC</em> trên hồ
                  sơ và tin đăng giúp thu hút khách thuê nhanh gấp 3 lần.
                </li>
              </ul>
            </div>

            {/* Nút hành động */}
            <div
              style={{
                display: 'flex',
                gap: '12px',
                justifyContent: 'center',
                flexWrap: 'wrap',
                marginBottom: '24px',
              }}
            >
              <Link
                to="/post-room"
                className="btn btn-primary"
                style={{ padding: '12px 24px', fontSize: '14px', fontWeight: 600 }}
              >
                Đăng tin phòng trọ ngay
              </Link>
              <Link
                to="/rooms"
                className="btn btn-outline"
                style={{ padding: '12px 24px', fontSize: '14px', fontWeight: 600 }}
              >
                Tìm phòng trọ
              </Link>
              <Link
                to="/profile"
                className="btn btn-outline"
                style={{ padding: '12px 24px', fontSize: '14px', fontWeight: 600 }}
              >
                Xem hồ sơ cá nhân
              </Link>
            </div>

            {/* Tùy chọn xác thực lại khi đổi CCCD mới */}
            <div
              style={{
                borderTop: '1px dashed #d5dfd3',
                paddingTop: '20px',
                textAlign: 'center',
              }}
            >
              <p style={{ fontSize: '13px', color: '#738174', marginBottom: '8px' }}>
                Bạn vừa làm lại thẻ Căn cước công dân gắn chip mới hoặc cần cập nhật lại thông tin cá nhân?
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsReverifying(true);
                  setCurrentStep(1);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#167c5a',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  textDecoration: 'underline',
                }}
              >
                <RefreshCw size={14} />
                <span>Thực hiện xác thực lại / Cập nhật thẻ CCCD mới</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {isReverifying && (
              <div
                style={{
                  marginBottom: '20px',
                  background: '#f5f7f4',
                  border: '1px solid #d5dfd3',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                }}
              >
                <div style={{ fontSize: '13px', color: '#334155' }}>
                  ℹ️ Bạn đang thực hiện xác thực lại / cập nhật thông tin CCCD mới.
                </div>
                <button
                  type="button"
                  onClick={() => setIsReverifying(false)}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #d5dfd3',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontSize: '12px',
                    color: '#475569',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <ArrowLeft size={14} />
                  <span>Quay lại chứng chỉ đã duyệt</span>
                </button>
              </div>
            )}

            {/* Banner giới thiệu */}
            <div style={{ marginBottom: '28px', textAlign: 'center' }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: '#ecfdf5',
                  color: '#059669',
                  padding: '6px 14px',
                  borderRadius: '20px',
                  fontSize: '13px',
                  fontWeight: 700,
                  marginBottom: '10px',
                  border: '1px solid #a7f3d0',
                }}
              >
                <Sparkles size={16} />
                <span>XÁC MINH TÀI KHOẢN</span>
              </div>
              <h1 style={{ fontSize: '28px', fontWeight: 800, color: '#233c2e', margin: '4px 0 8px 0' }}>
                Xác minh danh tính
              </h1>
              <p style={{ color: '#738174', fontSize: '15px', maxWidth: '640px', margin: '0 auto' }}>
                Chuẩn bị căn cước và chụp ảnh chân dung để xác minh tài khoản.
              </p>
            </div>

        {/* Thanh tiến trình Stepper 3 bước */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#ffffff',
            padding: '16px 24px',
            borderRadius: '12px',
            border: '1px solid #dde5dc',
            marginBottom: '28px',
            position: 'relative',
          }}
        >
          {/* Bước 1 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: currentStep >= 1 ? '#167c5a' : '#94a3b8',
              fontWeight: 700,
              fontSize: '14px',
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: currentStep > 1 ? '#167c5a' : currentStep === 1 ? '#e0f2fe' : '#f1f5f9',
                color: currentStep > 1 ? '#ffffff' : currentStep === 1 ? '#0369a1' : '#738174',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '14px',
              }}
            >
              {currentStep > 1 ? <Check size={18} /> : '1'}
            </div>
            <span>1. Thông tin cá nhân</span>
          </div>

          <div
            style={{
              flex: 1,
              height: '2px',
              background: currentStep > 1 ? '#167c5a' : '#dde5dc',
              margin: '0 12px',
            }}
          />

          {/* Bước 2 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: currentStep >= 2 ? '#167c5a' : '#94a3b8',
              fontWeight: 700,
              fontSize: '14px',
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: currentStep > 2 ? '#167c5a' : currentStep === 2 ? '#e0f2fe' : '#f1f5f9',
                color: currentStep > 2 ? '#ffffff' : currentStep === 2 ? '#0369a1' : '#738174',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '14px',
              }}
            >
              {currentStep > 2 ? <Check size={18} /> : '2'}
            </div>
            <span>2. Chụp CCCD trực tiếp</span>
          </div>

          <div
            style={{
              flex: 1,
              height: '2px',
              background: currentStep > 2 ? '#167c5a' : '#dde5dc',
              margin: '0 12px',
            }}
          />

          {/* Bước 3 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: currentStep >= 3 ? '#167c5a' : '#94a3b8',
              fontWeight: 700,
              fontSize: '14px',
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: currentStep >= 3 ? (result?.isSuccess ? '#167c5a' : '#e0f2fe') : '#f1f5f9',
                color: currentStep >= 3 ? (result?.isSuccess ? '#ffffff' : '#0369a1') : '#738174',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '14px',
              }}
            >
              {result?.isSuccess ? <Check size={18} /> : '3'}
            </div>
            <span>3. Selfie khuôn mặt</span>
          </div>
        </div>

        {/* NỘI DUNG TỪNG BƯỚC */}

        {/* BƯỚC 1: NHẬP THÔNG TIN CÁ NHÂN */}
        {currentStep === 1 && (
          <div
            style={{
              background: '#ffffff',
              padding: '32px',
              borderRadius: '16px',
              border: '1px solid #dde5dc',
              boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
              <FileText size={22} color="#167c5a" />
              <h2 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: '#233c2e' }}>
                Bước 1: Khai báo thông tin cá nhân theo CCCD
              </h2>
            </div>
            <p style={{ color: '#738174', fontSize: '14px', marginBottom: '24px' }}>
              Vui lòng nhập chính xác thông tin in trên thẻ Căn cước công dân của bạn. Hệ thống AI sẽ tự động đối chiếu
              thông tin này với kết quả quét thẻ ở Bước 2.
            </p>

            {infoError && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  fontSize: '14px',
                  marginBottom: '20px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <AlertCircle size={18} />
                <span>{infoError}</span>
              </div>
            )}

            <form onSubmit={handleStep1Submit}>
              <div className="sr-grid-two" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Họ và tên đầy đủ (in hoa) *
                  </label>
                  <input
                    type="text"
                    required
                    value={personalInfo.fullName}
                    onChange={(e) => setPersonalInfo({ ...personalInfo, fullName: e.target.value.toUpperCase() })}
                    placeholder="VD: NGUYỄN VĂN A"
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: '1px solid #d5dfd3',
                      fontSize: '14px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Số Căn cước công dân (12 số) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={12}
                    value={personalInfo.idCardNumber}
                    onChange={(e) => setPersonalInfo({ ...personalInfo, idCardNumber: e.target.value.replace(/\D/g, '') })}
                    placeholder="VD: 079201012345"
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: '1px solid #d5dfd3',
                      fontSize: '14px',
                      letterSpacing: '1px',
                    }}
                  />
                </div>
              </div>

              <div className="sr-grid-three" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Ngày sinh *
                  </label>
                  <input
                    type="date"
                    required
                    value={personalInfo.dob}
                    onChange={(e) => setPersonalInfo({ ...personalInfo, dob: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: '1px solid #d5dfd3',
                      fontSize: '14px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Giới tính *
                  </label>
                  <select
                    value={personalInfo.gender}
                    onChange={(e) => setPersonalInfo({ ...personalInfo, gender: e.target.value as any })}
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: '1px solid #d5dfd3',
                      fontSize: '14px',
                    }}
                  >
                    <option value="Nam">Nam</option>
                    <option value="Nữ">Nữ</option>
                    <option value="Khác">Khác</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Số điện thoại
                  </label>
                  <input
                    type="tel"
                    value={personalInfo.phone}
                    onChange={(e) => setPersonalInfo({ ...personalInfo, phone: e.target.value })}
                    placeholder="0987654321"
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: '1px solid #d5dfd3',
                      fontSize: '14px',
                    }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  Quê quán (theo CCCD)
                </label>
                <input
                  type="text"
                  value={personalInfo.hometown}
                  onChange={(e) => setPersonalInfo({ ...personalInfo, hometown: e.target.value })}
                  placeholder="VD: Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh"
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #d5dfd3',
                    fontSize: '14px',
                  }}
                />
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  Nơi thường trú (theo CCCD) *
                </label>
                <input
                  type="text"
                  required
                  value={personalInfo.address}
                  onChange={(e) => setPersonalInfo({ ...personalInfo, address: e.target.value })}
                  placeholder="VD: 123 Nguyễn Thị Minh Khai, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh"
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #d5dfd3',
                    fontSize: '14px',
                  }}
                />
              </div>

              <div
                style={{
                  background: '#f5f7f4',
                  border: '1px solid #dde5dc',
                  borderRadius: '8px',
                  padding: '12px 16px',
                  marginBottom: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  fontSize: '13px',
                  color: '#475569',
                }}
              >
                <Lock size={16} color="#167c5a" />
                <span>
                  Thông tin của bạn được mã hóa AES-256 và chỉ phục vụ việc đối chiếu xác minh danh tính người dùng thật.
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '12px 24px', fontSize: '15px' }}
                >
                  <span>Tiếp tục: Bước 2 - Chụp ảnh CCCD</span>
                  <ArrowRight size={18} />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* BƯỚC 2: CHỤP CCCD TRỰC TIẾP (BẮT BUỘC CAMERA, KHÔNG CHO TẢI ẢNH) */}
        {currentStep === 2 && (
          <div
            style={{
              background: '#ffffff',
              padding: '32px',
              borderRadius: '16px',
              border: '1px solid #dde5dc',
              boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <CreditCard size={22} color="#167c5a" />
                <h2 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: '#233c2e' }}>
                  Bước 2: Chụp ảnh Căn cước công dân trực tiếp qua Camera
                </h2>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    padding: '4px 10px',
                    borderRadius: '6px',
                    background: cccdSubStep === 'front' ? '#167c5a' : '#f1f5f9',
                    color: cccdSubStep === 'front' ? '#ffffff' : '#738174',
                  }}
                >
                  Mặt trước {frontFile && '✓'}
                </span>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    padding: '4px 10px',
                    borderRadius: '6px',
                    background: cccdSubStep === 'back' ? '#167c5a' : '#f1f5f9',
                    color: cccdSubStep === 'back' ? '#ffffff' : '#738174',
                  }}
                >
                  Mặt sau {backFile && '✓'}
                </span>
              </div>
            </div>

            <p style={{ color: '#b45309', fontSize: '13px', background: '#fffbeb', padding: '10px 14px', borderRadius: '8px', border: '1px solid #fde68a', marginBottom: '20px' }}>
              ⚠️ <strong>Lưu ý bảo mật:</strong> Hệ thống bắt buộc người dùng <strong>chụp ảnh trực tiếp</strong> qua Camera thiết bị, không cho phép tải ảnh có sẵn để ngăn chặn hành vi sử dụng CCCD giả mạo hoặc ảnh trên mạng.
            </p>

            {cameraError && (
              <div
                role="alert"
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  padding: '14px',
                  borderRadius: '10px',
                  marginBottom: '20px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  fontSize: '13px',
                }}
              >
                <VideoOff size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div style={{ flex: 1 }}>
                  <strong>Thông báo Camera:</strong> {cameraError}
                  <div style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => startCamera('environment')}
                      style={{
                        background: '#dc2626',
                        color: '#fff',
                        border: 'none',
                        padding: '6px 12px',
                        borderRadius: '6px',
                        fontSize: '12px',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      🔄 Thử lại kết nối Camera
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!isCameraActive && !cameraError && !(cccdSubStep === 'front' ? frontPreview : backPreview) &&
              <p role="status">Đang mở camera…</p>}
            {/* Khung Camera Viewport trực tiếp */}
            <div
              style={{
                position: 'relative',
                background: '#233c2e',
                borderRadius: '12px',
                overflow: 'hidden',
                aspectRatio: '16/9',
                maxHeight: '440px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '20px',
              }}
            >
              {/* Video Element nhận luồng camera */}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  display:
                    (cccdSubStep === 'front' && !frontPreview) || (cccdSubStep === 'back' && !backPreview)
                      ? 'block'
                      : 'none',
                }}
              />

              {/* Lớp phủ hướng dẫn căn chỉnh khung thẻ CCCD */}
              {((cccdSubStep === 'front' && !frontPreview) || (cccdSubStep === 'back' && !backPreview)) && (
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  {/* Khung viền thẻ CCCD */}
                  <div
                    style={{
                      width: '78%',
                      height: '75%',
                      border: '2px dashed #10b981',
                      borderRadius: '16px',
                      boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.55)',
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {/* Góc viền sáng */}
                    <div style={{ position: 'absolute', top: '-2px', left: '-2px', width: '24px', height: '24px', borderTop: '4px solid #34d399', borderLeft: '4px solid #34d399', borderTopLeftRadius: '14px' }} />
                    <div style={{ position: 'absolute', top: '-2px', right: '-2px', width: '24px', height: '24px', borderTop: '4px solid #34d399', borderRight: '4px solid #34d399', borderTopRightRadius: '14px' }} />
                    <div style={{ position: 'absolute', bottom: '-2px', left: '-2px', width: '24px', height: '24px', borderBottom: '4px solid #34d399', borderLeft: '4px solid #34d399', borderBottomLeftRadius: '14px' }} />
                    <div style={{ position: 'absolute', bottom: '-2px', right: '-2px', width: '24px', height: '24px', borderBottom: '4px solid #34d399', borderRight: '4px solid #34d399', borderBottomRightRadius: '14px' }} />

                    <span
                      style={{
                        background: 'rgba(0,0,0,0.65)',
                        color: '#ffffff',
                        padding: '6px 14px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        letterSpacing: '0.5px',
                      }}
                    >
                      {cccdSubStep === 'front' ? '🪪 Căn chỉnh MẶT TRƯỚC CCCD' : '🪪 Căn chỉnh MẶT SAU (CHIP & VÂN TAY)'}
                    </span>
                  </div>
                </div>
              )}

              {/* Hiển thị xem trước ảnh vừa chụp nếu đã chụp xong mặt hiện tại */}
              {cccdSubStep === 'front' && frontPreview && (
                <img
                  src={frontPreview}
                  alt="Mặt trước CCCD vừa chụp"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              )}

              {cccdSubStep === 'back' && backPreview && (
                <img
                  src={backPreview}
                  alt="Mặt sau CCCD vừa chụp"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              )}
            </div>

            {/* Các nút bấm thao tác chụp ảnh */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px', marginBottom: '24px' }}>
              {cccdSubStep === 'front' && !frontPreview && (
                <button
                  type="button"
                  onClick={handleCaptureFront}
                  disabled={!isCameraActive}
                  className="btn btn-primary"
                  style={{
                    padding: '14px 28px',
                    fontSize: '16px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '10px',
                    borderRadius: '30px',
                    boxShadow: '0 4px 14px rgba(22, 124, 90, 0.4)',
                  }}
                >
                  <Camera size={20} />
                  <span>Chụp ảnh MẶT TRƯỚC CCCD</span>
                </button>
              )}

              {cccdSubStep === 'front' && frontPreview && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setFrontPreview(null);
                      setFrontFile(null);
                      if (!isCameraActive && !cameraError) void startCamera('environment');
                    }}
                    className="btn btn-outline"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <RefreshCw size={16} />
                    <span>Chụp lại mặt trước</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCccdSubStep('back')}
                    className="btn btn-primary"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <span>Tiếp tục chụp mặt sau</span>
                    <ArrowRight size={16} />
                  </button>
                </>
              )}

              {cccdSubStep === 'back' && !backPreview && (
                <>
                  <button
                    type="button"
                    onClick={() => setCccdSubStep('front')}
                    className="btn btn-outline"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <ArrowLeft size={16} />
                    <span>Xem lại mặt trước</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCaptureBack}
                    disabled={!isCameraActive}
                    className="btn btn-primary"
                    style={{
                      padding: '14px 28px',
                      fontSize: '16px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '10px',
                      borderRadius: '30px',
                      boxShadow: '0 4px 14px rgba(22, 124, 90, 0.4)',
                    }}
                  >
                    <Camera size={20} />
                    <span>Chụp ảnh MẶT SAU CCCD</span>
                  </button>
                </>
              )}

              {cccdSubStep === 'back' && backPreview && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setBackPreview(null);
                      setBackFile(null);
                      if (!isCameraActive && !cameraError) void startCamera('environment');
                    }}
                    className="btn btn-outline"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <RefreshCw size={16} />
                    <span>Chụp lại mặt sau</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentStep(3)}
                    className="btn btn-primary"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                  >
                    <span>Tiếp tục: Bước 3 - Xác thực khuôn mặt</span>
                    <ArrowRight size={16} />
                  </button>
                </>
              )}
            </div>

            {/* Bảng xem trước tóm tắt 2 mặt đã chụp */}
            <div className="sr-grid-two" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', borderTop: '1px solid #dde5dc', paddingTop: '20px' }}>
              <div
                style={{
                  border: '1px solid #d5dfd3',
                  borderRadius: '10px',
                  padding: '12px',
                  background: frontFile ? '#f0fdf4' : '#f5f7f4',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 600, color: frontFile ? '#166534' : '#738174', marginBottom: '8px' }}>
                  {frontFile ? '✓ Mặt trước: Đã chụp' : '○ Mặt trước: Chưa chụp'}
                </div>
                {frontPreview ? (
                  <img src={frontPreview} alt="CCCD Front" style={{ height: '110px', width: '100%', objectFit: 'contain', borderRadius: '6px' }} />
                ) : (
                  <div style={{ height: '110px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '12px' }}>
                    Chưa có ảnh
                  </div>
                )}
              </div>

              <div
                style={{
                  border: '1px solid #d5dfd3',
                  borderRadius: '10px',
                  padding: '12px',
                  background: backFile ? '#f0fdf4' : '#f5f7f4',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 600, color: backFile ? '#166534' : '#738174', marginBottom: '8px' }}>
                  {backFile ? '✓ Mặt sau: Đã chụp' : '○ Mặt sau: Chưa chụp'}
                </div>
                {backPreview ? (
                  <img src={backPreview} alt="CCCD Back" style={{ height: '110px', width: '100%', objectFit: 'contain', borderRadius: '6px' }} />
                ) : (
                  <div style={{ height: '110px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '12px' }}>
                    Chưa có ảnh
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '24px' }}>
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="btn btn-outline"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <ArrowLeft size={16} />
                <span>Quay lại Bước 1</span>
              </button>

              {frontFile && backFile && (
                <button
                  type="button"
                  onClick={() => setCurrentStep(3)}
                  className="btn btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                >
                  <span>Chuyển sang Bước 3</span>
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* BƯỚC 3: XÁC THỰC KHUÔN MẶT SELFIE (BẮT BUỘC CAMERA, KHÔNG CHO TẢI ẢNH) */}
        {currentStep === 3 && (
          <div
            style={{
              background: '#ffffff',
              padding: '32px',
              borderRadius: '16px',
              border: '1px solid #dde5dc',
              boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
              <Smile size={22} color="#167c5a" />
              <h2 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: '#233c2e' }}>
                Bước 3: Chụp ảnh chân dung Selfie trực tiếp (Face Matching)
              </h2>
            </div>
            <p style={{ color: '#738174', fontSize: '14px', marginBottom: '20px' }}>
              Vui lòng nhìn thẳng vào ống kính camera phía trước. Không đeo khẩu trang hoặc kính râm. Hệ thống VNPT AI sẽ
              đối chiếu ảnh chân dung này với ảnh trên căn cước của bạn.
            </p>

            {cameraError && (
              <div
                role="alert"
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  padding: '14px',
                  borderRadius: '10px',
                  marginBottom: '20px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  fontSize: '13px',
                }}
              >
                <VideoOff size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div style={{ flex: 1 }}>
                  <strong>Thông báo Camera:</strong> {cameraError}
                  <div style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => startCamera('user')}
                      style={{
                        background: '#dc2626',
                        color: '#fff',
                        border: 'none',
                        padding: '6px 12px',
                        borderRadius: '6px',
                        fontSize: '12px',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      🔄 Thử lại kết nối Camera
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!isCameraActive && !cameraError && !selfiePreview && <p role="status">Đang mở camera…</p>}
            {/* Khung Camera Selfie */}
            <div
              style={{
                position: 'relative',
                background: '#233c2e',
                borderRadius: '12px',
                overflow: 'hidden',
                aspectRatio: '4/3',
                maxHeight: '440px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 24px auto',
                maxWidth: '560px',
              }}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  display: !selfiePreview ? 'block' : 'none',
                  transform: 'scaleX(-1)', // Hiệu ứng gương tự nhiên cho camera trước
                }}
              />

              {/* Khung hướng dẫn Elip Oval khuôn mặt */}
              {!selfiePreview && (
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  <div
                    style={{
                      width: '240px',
                      height: '320px',
                      border: '3px dashed #10b981',
                      borderRadius: '50%',
                      boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.65)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span
                      style={{
                        background: 'rgba(0,0,0,0.7)',
                        color: '#ffffff',
                        padding: '6px 14px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                      }}
                    >
                      👤 Giữ thẳng khuôn mặt
                    </span>
                  </div>
                </div>
              )}

              {/* Ảnh xem trước sau khi chụp */}
              {selfiePreview && (
                <img
                  src={selfiePreview}
                  alt="Ảnh chân dung Selfie vừa chụp"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              )}
            </div>

            {/* Các nút bấm thao tác chụp Selfie */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px', marginBottom: '28px' }}>
              {!selfiePreview ? (
                <button
                  type="button"
                  onClick={handleCaptureSelfie}
                  disabled={!isCameraActive}
                  className="btn btn-primary"
                  style={{
                    padding: '14px 28px',
                    fontSize: '16px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '10px',
                    borderRadius: '30px',
                    boxShadow: '0 4px 14px rgba(22, 124, 90, 0.4)',
                  }}
                >
                  <Camera size={20} />
                  <span>📸 Chụp ảnh chân dung Selfie</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSelfiePreview(null);
                    setSelfieFile(null);
                    if (!isCameraActive && !cameraError) void startCamera('user');
                  }}
                  className="btn btn-outline"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <RefreshCw size={16} />
                  <span>Chụp lại ảnh Selfie</span>
                </button>
              )}
            </div>

            {/* Thẻ tóm tắt tổng thể dữ liệu trước khi gửi xác thực */}
            {selfieFile && frontFile && backFile && (
              <div
                style={{
                  background: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: '12px',
                  padding: '20px',
                  marginBottom: '24px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#166534', fontWeight: 700, fontSize: '15px', marginBottom: '12px' }}>
                  <CheckCircle2 size={18} />
                  <span>Đã thu thập đầy đủ dữ liệu 3 bước. Sẵn sàng thẩm định AI!</span>
                </div>

                <div className="sr-grid-two" style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '16px', fontSize: '13px', color: '#334155' }}>
                  <div>
                    <div><strong>Họ tên:</strong> {personalInfo.fullName}</div>
                    <div><strong>Số CCCD:</strong> {personalInfo.idCardNumber}</div>
                    <div><strong>Ngày sinh:</strong> {personalInfo.dob} • <strong>Giới tính:</strong> {personalInfo.gender}</div>
                    <div><strong>Thường trú:</strong> {personalInfo.address}</div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <div style={{ flex: 1, textAlign: 'center' }}>
                      <img src={frontPreview!} alt="Front" style={{ width: '100%', height: '60px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #d5dfd3' }} />
                      <span style={{ fontSize: '10px', color: '#166534', fontWeight: 600 }}>CCCD Trước</span>
                    </div>
                    <div style={{ flex: 1, textAlign: 'center' }}>
                      <img src={backPreview!} alt="Back" style={{ width: '100%', height: '60px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #d5dfd3' }} />
                      <span style={{ fontSize: '10px', color: '#166534', fontWeight: 600 }}>CCCD Sau</span>
                    </div>
                    <div style={{ flex: 1, textAlign: 'center' }}>
                      <img src={selfiePreview!} alt="Selfie" style={{ width: '100%', height: '60px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #d5dfd3' }} />
                      <span style={{ fontSize: '10px', color: '#166534', fontWeight: 600 }}>Ảnh Selfie</span>
                    </div>
                  </div>
                </div>

                {/* Xác minh qua VNPT eKYC */}
                <div
                  style={{
                    background: '#f5f7f4',
                    border: '1px solid #dde5dc',
                    borderRadius: '10px',
                    padding: '14px 18px',
                    marginTop: '16px',
                    fontSize: '13px',
                    color: '#334155',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    textAlign: 'left',
                  }}
                >
                  <ShieldCheck size={26} color="#167c5a" style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 700, color: '#233c2e', marginBottom: '2px' }}>
                      Xác minh qua VNPT eKYC
                    </div>
                    <div style={{ fontSize: '12px', color: '#738174' }}>
                      Ảnh căn cước và ảnh chân dung được gửi đến VNPT eKYC để đối chiếu danh tính của bạn.
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: '20px', textAlign: 'center' }}>
                  <button
                    type="button"
                    onClick={handleFinalVerify}
                    className="btn btn-primary"
                    style={{
                      padding: '14px 32px',
                      fontSize: '16px',
                      fontWeight: 700,
                      borderRadius: '8px',
                      boxShadow: '0 4px 16px rgba(22, 124, 90, 0.4)',
                    }}
                  >
                    Xác minh danh tính
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="btn btn-outline"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <ArrowLeft size={16} />
                <span>Quay lại Bước 2</span>
              </button>
            </div>
          </div>
        )}

        {/* BƯỚC 4: MÀN HÌNH ĐANG XỬ LÝ HOẶC KẾT QUẢ XÁC THỰC */}
        {isProcessing && (
          <div
            style={{
              background: '#ffffff',
              padding: '48px 32px',
              borderRadius: '16px',
              border: '1px solid #dde5dc',
              textAlign: 'center',
              boxShadow: '0 4px 20px rgba(0,0,0,0.04)',
            }}
          >
            <div style={{ width: '64px', height: '64px', margin: '0 auto 20px auto', borderRadius: '50%', background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <RefreshCw size={32} color="#167c5a" style={{ animation: 'spin 1.5s linear infinite' }} />
            </div>
            <h3 style={{ fontSize: '20px', fontWeight: 700, color: '#233c2e', marginBottom: '8px' }}>
              Đang kiểm tra thông tin và ảnh chụp…
            </h3>
            <p style={{ color: '#738174', fontSize: '14px', maxWidth: '500px', margin: '0 auto 24px auto' }}>
              {processingStage}
            </p>
            <div style={{ width: '280px', height: '6px', background: '#dde5dc', borderRadius: '3px', margin: '0 auto', overflow: 'hidden' }}>
              <div style={{ width: '70%', height: '100%', background: '#167c5a', borderRadius: '3px', animation: 'indeterminate 2s infinite linear' }} />
            </div>
          </div>
        )}

        {!isProcessing && currentStep === 4 && (
          <div
            style={{
              background: '#ffffff',
              padding: '36px',
              borderRadius: '16px',
              border: '1px solid #dde5dc',
              boxShadow: '0 4px 20px rgba(0,0,0,0.04)',
            }}
          >
            {result?.isSuccess ? (
              <div>
                <div style={{ textAlign: 'center', marginBottom: '28px' }}>
                  <div
                    style={{
                      width: '72px',
                      height: '72px',
                      borderRadius: '50%',
                      background: '#dcfce7',
                      color: '#15803d',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 16px auto',
                    }}
                  >
                    <CheckCircle2 size={42} />
                  </div>
                  <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#166534', margin: '0 0 6px 0' }}>
                    Xác minh thành công
                  </h2>
                  <p style={{ color: '#475569', fontSize: '15px' }}>
                    Tài khoản của bạn đã được chứng nhận là <strong>Người dùng thật</strong> với độ tin cậy đạt chuẩn an toàn.
                  </p>
                </div>

                {/* Đồng hồ điểm tin cậy */}
                <div
                  style={{
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    borderRadius: '12px',
                    padding: '20px',
                    marginBottom: '28px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-around',
                    flexWrap: 'wrap',
                    gap: '16px',
                  }}
                >
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '13px', color: '#166534', fontWeight: 600 }}>Đối chiếu khuôn mặt</div>
                    <div style={{ fontSize: '36px', fontWeight: 800, color: '#15803d' }}>
                      Đã đối chiếu
                    </div>
                    <div style={{ fontSize: '12px', color: '#15803d', fontWeight: 700 }}>Ảnh chân dung đã được đối chiếu</div>
                  </div>

                  <div style={{ height: '60px', width: '1px', background: '#bbf7d0' }} />

                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '13px', color: '#166534', fontWeight: 600 }}>Trạng thái hồ sơ</div>
                    <div style={{ fontSize: '18px', fontWeight: 700, color: '#15803d', marginTop: '6px' }}>
                      ĐÃ ĐƯỢC PHÊ DUYỆT
                    </div>
                    <div style={{ fontSize: '12px', color: '#738174' }}>Cập nhật lúc: {new Date().toLocaleTimeString('vi-VN')}</div>
                  </div>
                </div>

                {/* Bảng đối chiếu thông tin đã bóc tách OCR */}
                <div style={{ marginBottom: '28px' }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#233c2e', marginBottom: '12px' }}>
                    Thông tin trên căn cước
                  </h3>
                  <div
                    style={{
                      border: '1px solid #dde5dc',
                      borderRadius: '10px',
                      overflow: 'hidden',
                      fontSize: '14px',
                    }}
                  >
                    <div className="sr-details-grid" style={{ display: 'grid', gridTemplateColumns: '180px 1fr', padding: '12px 16px', background: '#f5f7f4', borderBottom: '1px solid #dde5dc' }}>
                      <strong style={{ color: '#475569' }}>Số thẻ CCCD:</strong>
                      <span style={{ fontWeight: 700, color: '#233c2e' }}>{result.idCardNumberMasked || personalInfo.idCardNumber}</span>
                    </div>
                    <div className="sr-details-grid" style={{ display: 'grid', gridTemplateColumns: '180px 1fr', padding: '12px 16px', background: '#ffffff', borderBottom: '1px solid #dde5dc' }}>
                      <strong style={{ color: '#475569' }}>Họ và tên chủ thẻ:</strong>
                      <span style={{ fontWeight: 700, color: '#233c2e' }}>{result.idCardName || personalInfo.fullName}</span>
                    </div>
                    <div className="sr-details-grid" style={{ display: 'grid', gridTemplateColumns: '180px 1fr', padding: '12px 16px', background: '#f5f7f4', borderBottom: '1px solid #dde5dc' }}>
                      <strong style={{ color: '#475569' }}>Ngày tháng năm sinh:</strong>
                      <span>{result.idCardDob || personalInfo.dob}</span>
                    </div>
                    <div className="sr-details-grid" style={{ display: 'grid', gridTemplateColumns: '180px 1fr', padding: '12px 16px', background: '#ffffff' }}>
                      <strong style={{ color: '#475569' }}>Địa chỉ thường trú:</strong>
                      <span>{result.idCardAddress || personalInfo.address}</span>
                    </div>
                  </div>
                </div>

                {/* Quyền lợi đã mở khóa */}
                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '10px', padding: '16px', marginBottom: '28px' }}>
                  <div style={{ fontWeight: 700, color: '#065f46', fontSize: '14px', marginBottom: '6px' }}>
                    Bạn có thể tiếp tục
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '20px', color: '#047857', fontSize: '13px', lineHeight: 1.6 }}>
                    <li>Được phép đăng tin cho thuê phòng trọ (dành cho Chủ nhà).</li>
                    <li>Được phép gửi yêu cầu thuê phòng và thực hiện hợp đồng đặt cọc an toàn.</li>
                    <li>Huy hiệu chứng nhận <strong>✓ eKYC</strong> hiển thị công khai trên hồ sơ tăng độ tin cậy 100%.</li>
                  </ul>
                </div>

                {/* Nút hành động sau khi thành công */}
                <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
                  <Link to="/post-room" className="btn btn-primary" style={{ padding: '12px 24px', fontSize: '14px' }}>
                    Đăng tin phòng trọ ngay
                  </Link>
                  <Link to="/rooms" className="btn btn-outline" style={{ padding: '12px 24px', fontSize: '14px' }}>
                    Tìm phòng trọ
                  </Link>
                  <Link to="/profile" className="btn btn-outline" style={{ padding: '12px 24px', fontSize: '14px' }}>
                    Xem hồ sơ cá nhân
                  </Link>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ textAlign: 'center', marginBottom: '24px' }}>
                  <div
                    style={{
                      width: '72px',
                      height: '72px',
                      borderRadius: '50%',
                      background: '#fee2e2',
                      color: '#b91c1c',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 16px auto',
                    }}
                  >
                    <AlertCircle size={42} />
                  </div>
                  <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#991b1b', margin: '0 0 6px 0' }}>
                    {providerUnavailable ? 'Dịch vụ xác thực tạm gián đoạn' : 'Chưa xác minh được danh tính'}
                  </h2>
                  {providerUnavailable && (
                    <p style={{ color: '#738174', fontSize: '14px' }}>Bạn có thể thử lại với ảnh đã chụp.</p>
                  )}
                </div>

                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    padding: '16px 20px',
                    borderRadius: '10px',
                    marginBottom: '24px',
                    fontSize: '14px',
                    lineHeight: 1.6,
                  }}
                >
                  <strong>{providerUnavailable ? 'Trạng thái dịch vụ' : 'Chi tiết'}</strong><br />{errorMessage}
                </div>

                {!providerUnavailable && <div style={{ background: '#f5f7f4', border: '1px solid #dde5dc', borderRadius: '10px', padding: '16px', marginBottom: '28px' }}>
                  <div style={{ fontWeight: 700, color: '#334155', fontSize: '14px', marginBottom: '6px' }}>
                    Gợi ý khắc phục khi chụp lại:
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '20px', color: '#738174', fontSize: '13px', lineHeight: 1.6 }}>
                    <li>Đảm bảo nơi chụp có đủ ánh sáng tự nhiên, không bị bóng mờ che khuất khuôn mặt.</li>
                    <li>Căn chỉnh toàn bộ 4 góc của thẻ CCCD nằm gọn bên trong khung hướng dẫn.</li>
                    <li>Khi chụp selfie, nhìn thẳng trực diện vào ống kính, không đeo kính râm hay khẩu trang.</li>
                  </ul>
                </div>}

                <div style={{ textAlign: 'center' }}>
                  <button
                    type="button"
                    onClick={providerUnavailable ? handleFinalVerify : handleResetFlow}
                    className="btn btn-primary"
                    style={{ padding: '12px 28px', fontSize: '15px', fontWeight: 700 }}
                  >
                    Xác minh lại
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
          </>
        )}
      </div>
    </main>
  );
}
