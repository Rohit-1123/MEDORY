from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.errors import AppError
from app.security.deps import staff_only

router = APIRouter(prefix="/nfc", tags=["future"], dependencies=[Depends(staff_only)])


class NfcResolveRequest(BaseModel):
    identifier: str


@router.post("/resolve")
def resolve(_: NfcResolveRequest):
    """Reserved for V3 (NFC / QR health card): secure identifier -> Patient ID. Not implemented yet."""
    raise AppError(501, "NOT_IMPLEMENTED", "NFC/QR resolution arrives in a future version.")
