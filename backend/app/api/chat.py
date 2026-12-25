from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.agent.conversation_service import AgentConversationService
from app.agent.gemini_service import GeminiService
from app.agent.mcp_client import MCPToolClient
from app.config import get_settings
from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.chat import ChatRequest, ChatResponse


router = APIRouter(prefix="/api", tags=["chat"])
bearer_scheme = HTTPBearer(auto_error=True)


@router.post("/chat", response_model=ChatResponse)
async def chat(
    payload: ChatRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> ChatResponse:
    settings = get_settings()
    gemini = GeminiService(
        api_key=settings.gemini_api_key,
        model=settings.gemini_model,
    )
    mcp = MCPToolClient(settings.mcp_url)
    service = AgentConversationService(
        db=db,
        user=user,
        bearer_token=credentials.credentials,
        gemini=gemini,
        mcp=mcp,
    )
    return await service.process(payload.message, payload.conversation_id)
