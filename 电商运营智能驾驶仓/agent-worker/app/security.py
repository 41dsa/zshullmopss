from fastapi import Header, HTTPException, status

from app.config import get_settings

INTERNAL_HEADER = "x-internal-token"


async def require_internal_token(x_internal_token: str | None = Header(default=None, alias=INTERNAL_HEADER)) -> None:
    settings = get_settings()
    if not x_internal_token or x_internal_token != settings.internal_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid or missing internal token",
        )
