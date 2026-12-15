from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, Field, field_validator


class ChatbotRoom(BaseModel):
    room_id: Union[str, int]
    title: str
    district: str
    price: float = Field(gt=0)
    area: float = Field(gt=0)
    address: Optional[str] = None
    amenities: List[str] = Field(default_factory=list)
    amenity_aliases: List[str] = Field(default_factory=list)


class ChatbotContext(BaseModel):
    room_id: Optional[Union[str, int]] = Field(default=None, description="UUID phòng trọ đang xem")
    district: Optional[str] = Field(default=None, examples=["Quận 7"], description="Khu vực đang xem")
    current_page: Optional[str] = Field(default=None, examples=["room_detail"], description="Trang hiện tại của user")
    room: Optional[ChatbotRoom] = None


class ChatbotSource(BaseModel):
    title: str
    url: str
    verified_at: str
    effective_from: Optional[str] = None


class ChatbotRequest(BaseModel):
    user_id: Optional[Union[str, int]] = None
    session_id: str = Field(..., min_length=1, max_length=200, description="ID phiên hội thoại")
    message: str = Field(..., min_length=1, max_length=2000)
    context: Optional[ChatbotContext] = None
    candidate_rooms: Optional[List[ChatbotRoom]] = None

    @field_validator("message", mode="before")
    @classmethod
    def trim_message(cls, value):
        return value.strip() if isinstance(value, str) else value


class ChatbotResponse(BaseModel):
    reply: str = Field(
        ...,
        examples=["Phòng #45 hiện tại cho phép nuôi thú cưng. Bạn có thể liên hệ chủ nhà để trao đổi cụ thể hơn nhé!"],
        description="Câu trả lời tự nhiên của trợ lý AI"
    )
    intent: str = Field(
        ...,
        examples=["ask_pet_policy"],
        description="Ý định người dùng được nhận diện: ask_pet_policy, ask_price_fee, ask_amenities, search_new_room, ask_location, ask_contact_contract, general_greeting"
    )
    suggested_rooms: List[Any] = Field(
        default=[],
        examples=[[45, 78]],
        description="Danh sách ID hoặc đối tượng phòng trọ đề xuất liên quan"
    )
    session_id: str = Field(..., examples=["session-abc-123"])
    confidence: float = Field(default=0.90, ge=0.0, le=1.0, examples=[0.92])
    entities: Optional[Dict[str, Any]] = Field(default=None, description="Các thực thể trích xuất nếu có")
    sources: List[ChatbotSource] = Field(default_factory=list)
    follow_up_questions: List[str] = Field(default_factory=list)


class ChatMessage(BaseModel):
    role: str = Field(..., examples=["user"])
    content: str = Field(..., examples=["phòng này có được nuôi thú cưng không?"])
    timestamp: str


class ChatHistoryResponse(BaseModel):
    session_id: str
    total_messages: int
    messages: List[ChatMessage]
