import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Bot, Send, Sparkles, RotateCcw, ChevronDown, ExternalLink } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { aiService } from '../services/aiService';
import type { ChatMessage, SuggestedRoom } from '../types/ai';
import { chatbotContext, safeChatSource, chatSourceDate } from '../utils/chatbot';
import { useAuth } from '../context/AuthContext';

const QUICK_PROMPTS = [
  'Giá điện Quận 7 khác Bình Thạnh không?',
  'Phòng có cho nuôi thú cưng không?',
  'Tìm phòng Quận 7 dưới 5 triệu',
  'Thủ tục đặt cọc và hợp đồng',
];

export default function ChatbotWidget({ launcherSlot }: { launcherSlot?: HTMLElement | null }) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [{ id: crypto.randomUUID(), sender: 'bot',
    text: 'Chào bạn! Bạn muốn tìm phòng hay cần hỏi về chi phí và hợp đồng thuê?',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const latestAnswerRef = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const sending = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLInputElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const restoreLauncherFocus = useRef(true);
  const { user } = useAuth();

  const navigate = useNavigate();
  const location = useLocation();
  const assistantVisible = !/^\/(admin|chat|login|register|forgot-password)(\/|$)/.test(location.pathname);

  useEffect(() => {
    if (!isOpen || !assistantVisible) return;
    restoreLauncherFocus.current = true;
    const frame = window.requestAnimationFrame(() => questionRef.current?.focus());
    const panel = panelRef.current;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); setIsOpen(false); }
    };
    panel?.addEventListener('keydown', handleEscape);
    const handleOutsideFocus = (event: FocusEvent) => {
      if (panel && !panel.contains(event.target as Node) && !launcherRef.current?.contains(event.target as Node)) {
        restoreLauncherFocus.current = false;
        setIsOpen(false);
      }
    };
    document.addEventListener('focusin', handleOutsideFocus);
    const launcher = launcherRef;
    const restoreFocus = restoreLauncherFocus;
    return () => {
      window.cancelAnimationFrame(frame);
      panel?.removeEventListener('keydown', handleEscape);
      document.removeEventListener('focusin', handleOutsideFocus);
      if (restoreFocus.current) launcher.current?.focus();
    };
  }, [isOpen, assistantVisible]);

  // Khởi tạo hoặc lấy sessionId từ sessionStorage
  const [sessionId, setSessionId] = useState<string>(() => {
    const existing = sessionStorage.getItem('smartrental_ai_session');
    if (existing) return existing;
    const newId = crypto.randomUUID();
    sessionStorage.setItem('smartrental_ai_session', newId);
    return newId;
  });

  // Scroll xuống cuối tin nhắn
  useEffect(() => {
    if (isOpen) {
      if (messages.at(-1)?.sender === 'bot') latestAnswerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      generation.current++;
      sending.current = false;
      setIsLoading(false);
      const id = crypto.randomUUID();
      sessionStorage.setItem('smartrental_ai_session', id);
      setSessionId(id);
      setMessages([{ id: crypto.randomUUID(), sender: 'bot', text: 'Chào bạn! Bạn muốn tìm phòng hay cần hỏi về chi phí và hợp đồng thuê?', timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }]);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user?.id]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || sending.current) return;
    sending.current = true;
    const currentGeneration = generation.current;

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInputMessage('');
    setIsLoading(true);

    try {
      const response = await aiService.sendChatMessage({
        session_id: sessionId,
        message: text,
        context: chatbotContext(location.pathname, location.search),
      });

      if (generation.current !== currentGeneration) return;
      const botMessage: ChatMessage = {
        id: crypto.randomUUID(),
        sender: 'bot',
        text: response.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        intent: response.intent,
        suggestedRooms: response.suggested_rooms,
        sources: response.sources,
        followUps: response.follow_up_questions,
      };

      setMessages((prev) => [...prev, botMessage]);
    } catch (error) {
      if (generation.current !== currentGeneration) return;
      console.warn('Lỗi kết nối tới AI Chatbot:', error);
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          sender: 'bot',
          text: 'Trợ lý đang tạm gián đoạn. Bạn vui lòng gửi lại câu hỏi sau ít giây.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      if (generation.current === currentGeneration) { sending.current = false; setIsLoading(false); }
    }
  };

  const handleResetChat = () => {
    generation.current++;
    sending.current = false;
    setIsLoading(false);
    setInputMessage('');
    const newSession = crypto.randomUUID();
    setSessionId(newSession);
    sessionStorage.setItem('smartrental_ai_session', newSession);
    setMessages([
      {
        id: 'welcome-reset',
        sender: 'bot',
        text: 'Bạn muốn tìm phòng hay cần hỏi về chi phí và hợp đồng thuê?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const handleNavigateRoom = (room: number | SuggestedRoom) => {
    if (typeof room === 'object' && room.room_id) {
      navigate(`/rooms/${room.room_id}`);
    } else if (typeof room === 'object' && room.district) {
      navigate(`/rooms?district=${encodeURIComponent(room.district)}`);
    } else {
      navigate('/rooms');
    }
    setIsOpen(false);
  };

  if (!assistantVisible) return null;

  return (
    <div className="rental-assistant" style={{ position: 'fixed', bottom: '24px', right: '24px', zIndex: 120 }}>
      {/* Nút bấm tròn mở/đóng Chatbot */}
      {launcherSlot ? createPortal(
        <button type="button" className="btn btn-outline" ref={launcherRef} aria-label="Hỏi trợ lý" title="Hỏi trợ lý"
          aria-haspopup="dialog" aria-expanded={isOpen} onClick={() => setIsOpen(open => !open)}>
          <Sparkles size={18} aria-hidden="true" /><span>Hỏi trợ lý</span>
        </button>, launcherSlot,
      ) : !isOpen && (
        <button
          ref={launcherRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={false}
          onClick={() => setIsOpen(true)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            background: 'linear-gradient(135deg, #216c4d 0%, #2d805c 100%)',
            color: '#fff',
            border: 'none',
            borderRadius: '9999px',
            padding: '14px 22px',
            fontSize: '15px',
            fontWeight: 600,
            cursor: 'pointer',
            boxShadow: '0 10px 25px -5px rgba(37, 99, 235, 0.4), 0 8px 10px -6px rgba(37, 99, 235, 0.3)',
            transition: 'all 0.25s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-3px)')}
          onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
        >
          <Sparkles size={20} aria-hidden="true" />
          <span>Hỏi trợ lý</span>
        </button>
      )}

      {/* Cửa sổ Chatbot dạng Modal */}
      {isOpen && (
        <div
          ref={panelRef}
          className="rental-assistant-panel"
          role="dialog"
          aria-label="Trò chuyện với SmartRental AI"
          style={{
            width: '480px',
            maxWidth: 'calc(100vw - 32px)',
            height: '650px',
            maxHeight: 'calc(100vh - 100px)',
            background: '#ffffff',
            borderRadius: '20px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            border: '1px solid #e2e8f0',
            animation: 'fadeInUp 0.2s ease',
          }}
        >
          {/* Header */}
          <div
            style={{
              background: 'linear-gradient(135deg, #1c583e 0%, #2d805c 100%)',
              color: '#ffffff',
              padding: '16px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '50%',
                  background: 'rgba(255, 255, 255, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Bot size={22} color="#ffffff" />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  SmartRental AI

                </div>
                <div style={{ fontSize: '12px', opacity: 0.85 }}>Tìm phòng và giải đáp chi phí thuê</div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                onClick={handleResetChat}
                title="Làm mới đoạn chat"
                aria-label="Bắt đầu cuộc trò chuyện mới"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#ffffff',
                  cursor: 'pointer',
                  padding: '6px',
                  borderRadius: '6px',
                  opacity: 0.85,
                }}
              >
                <RotateCcw size={17} />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                title="Thu nhỏ"
                aria-label="Đóng trợ lý"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#ffffff',
                  cursor: 'pointer',
                  padding: '6px',
                  borderRadius: '6px',
                  opacity: 0.85,
                }}
              >
                <ChevronDown size={20} />
              </button>
            </div>
          </div>

          {/* Body tin nhắn */}
          <div
            role="log"
            aria-label="Nội dung trò chuyện"
            aria-live="polite"
            aria-relevant="additions"
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              background: '#f8fafc',
            }}
          >
            {messages.map((msg, index) => (
              <div
                key={msg.id}
                ref={msg.sender === 'bot' && index === messages.length - 1 ? latestAnswerRef : undefined}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: msg.sender === 'user' ? 'flex-end' : 'flex-start',
                }}
              >
                <div
                  style={{
                    maxWidth: msg.sender === 'bot' ? '96%' : '82%',
                    padding: '12px 16px',
                    borderRadius:
                      msg.sender === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                    background: msg.sender === 'user' ? '#216c4d' : '#ffffff',
                    color: msg.sender === 'user' ? '#ffffff' : '#1e293b',
                    fontSize: '14px',
                    lineHeight: '1.5',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                    border: msg.sender === 'user' ? 'none' : '1px solid #e2e8f0',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  <span className="chat-message-bubble">{msg.text}</span>
                  {msg.sources?.some(source => safeChatSource(source.url)) && <details style={{ marginTop: 12, borderTop: '1px solid #e2e8f0', paddingTop: 8, fontSize: 12, whiteSpace: 'normal' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Nguồn và thời điểm cập nhật</summary>
                    {msg.sources.filter(source => safeChatSource(source.url)).map(source => <div key={source.url} style={{ marginTop: 6 }}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.title} ↗</a><div style={{ color: '#64748b' }}>Đối chiếu ngày {chatSourceDate(source.verified_at)}{source.effective_from ? ` · Áp dụng từ ${chatSourceDate(source.effective_from)}` : ''}</div></div>)}
                  </details>}
                  {msg.followUps && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, whiteSpace: 'normal' }}>
                    {msg.followUps.map(question => <button type="button" key={question} disabled={isLoading} onClick={() => void handleSendMessage(question)} style={{ border: '1px solid #d7e6d3', background: '#f0f6ef', color: '#24543a', borderRadius: 10, padding: '6px 9px', textAlign: 'left', cursor: 'pointer', fontSize: 12 }}>{question}</button>)}
                  </div>}

                  {/* Card phòng gợi ý đính kèm nếu có */}
                  {msg.suggestedRooms && msg.suggestedRooms.length > 0 && (
                    <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>
                        Phòng trọ phù hợp gợi ý:
                      </div>
                      {msg.suggestedRooms.map((room, idx) => {
                        const isNum = typeof room === 'number';
                        const roomId = isNum ? room : room.room_id;
                        const roomTitle = isNum ? `Phòng trọ đề xuất #${room}` : room.title;
                        const subInfo = isNum ? 'Bấm để tìm kiếm trên hệ thống' : `${room.price.toLocaleString('vi-VN')} đ/tháng • ${room.district}`;
                        return (
                          <div
                            key={roomId || idx}
                            onClick={() => handleNavigateRoom(room)}
                            style={{
                              background: '#f1f5f9',
                              borderRadius: '10px',
                              padding: '10px 12px',
                              cursor: 'pointer',
                              border: '1px solid #cbd5e1',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              transition: 'all 0.15s ease',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.borderColor = '#216c4d')}
                            onMouseLeave={(e) => (e.currentTarget.style.borderColor = '#cbd5e1')}
                          >
                            <div>
                              <div style={{ fontWeight: 600, fontSize: '13px', color: '#1e293b' }}>
                                {roomTitle}
                              </div>
                              <div style={{ fontSize: '12px', color: '#dc2626', fontWeight: 700, marginTop: '2px' }}>
                                {subInfo}
                              </div>
                            </div>
                            <ExternalLink size={15} color="#216c4d" />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <span style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px', padding: '0 4px' }}>
                  {msg.timestamp}
                </span>
              </div>
            ))}

            {isLoading && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px' }}>
                <span
                  style={{
                    display: 'inline-block',
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: '#2d805c',
                    animation: 'pulse 1s infinite',
                  }}
                />
                <span style={{ fontSize: '13px', color: '#64748b' }}>AI đang soạn phản hồi...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick chips gợi ý câu hỏi */}
          {messages.length <= 1 && <div
            style={{
              padding: '8px 12px',
              background: '#ffffff',
              borderTop: '1px solid #f1f5f9',
              display: 'flex',
              gap: '6px',
              overflowX: 'auto',
              whiteSpace: 'nowrap',
            }}
          >
            {QUICK_PROMPTS.map((prompt, idx) => (
              <button
                key={idx}
                onClick={() => handleSendMessage(prompt)}
                disabled={isLoading}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '9999px',
                  padding: '5px 11px',
                  fontSize: '12px',
                  color: '#475569',
                  cursor: 'pointer',
                  flexShrink: 0,
                  transition: 'background 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = '#f0f6ef';
                  e.currentTarget.style.color = '#1d4ed8';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = '#f8fafc';
                  e.currentTarget.style.color = '#475569';
                }}
              >
                {prompt}
              </button>
            ))}
          </div>}

          <p id="chatbot-data-note" style={{ margin: '6px 16px', fontSize: '12px', color: '#475569' }}>
            Câu hỏi được gửi đến dịch vụ AI. Tránh nhập số giấy tờ, mã OTP hoặc mật khẩu.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            style={{
              padding: '12px 16px',
              background: '#ffffff',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <input
              ref={questionRef}
              type="text"
              aria-label="Câu hỏi cho SmartRental AI"
              aria-describedby="chatbot-data-note"
              maxLength={2000}
              placeholder="Nhập câu hỏi của bạn..."
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              disabled={isLoading}
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: '9999px',
                border: '1px solid #cbd5e1',
                fontSize: '14px',
                outline: 'none',
              }}
              onFocus={(e) => (e.target.style.borderColor = '#216c4d')}
              onBlur={(e) => (e.target.style.borderColor = '#cbd5e1')}
            />
            <button
              type="submit"
              aria-label="Gửi câu hỏi"
              disabled={!inputMessage.trim() || isLoading}
              style={{
                background: inputMessage.trim() && !isLoading ? '#216c4d' : '#94a3b8',
                color: '#ffffff',
                border: 'none',
                borderRadius: '50%',
                width: '40px',
                height: '40px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: inputMessage.trim() && !isLoading ? 'pointer' : 'default',
                transition: 'background 0.2s ease',
              }}
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
