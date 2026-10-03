import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Gender = Literal["Male", "Female", "Other"]
BloodGroup = Literal["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]

_PHONE_RE = re.compile(r"^\+?\d{7,15}$")


def normalize_phone(value: str) -> str:
    cleaned = re.sub(r"[\s\-().]", "", value.strip())
    if not _PHONE_RE.match(cleaned):
        raise ValueError("Enter a valid phone number (7-15 digits, optional leading +).")
    return cleaned


_ABHA_ADDRESS_RE = re.compile(r"^[a-z0-9][a-z0-9._]{2,31}@[a-z]{2,10}$")


def normalize_abha_number(value: str | None) -> str | None:
    """ABHA number: 14 digits, shown as XX-XXXX-XXXX-XXXX."""
    if not value or not value.strip():
        return None
    digits = re.sub(r"[\s-]", "", value)
    if not re.fullmatch(r"\d{14}", digits):
        raise ValueError("ABHA number must be 14 digits (XX-XXXX-XXXX-XXXX).")
    return f"{digits[:2]}-{digits[2:6]}-{digits[6:10]}-{digits[10:]}"


def normalize_abha_address(value: str | None) -> str | None:
    """ABHA address, e.g. priya.sharma@abdm (sandbox: @sbx)."""
    if not value or not value.strip():
        return None
    v = value.strip().lower()
    if not _ABHA_ADDRESS_RE.match(v):
        raise ValueError("ABHA address looks like name@abdm (letters, digits, dots or underscores before the @).")
    return v


def _blank_to_none(value):
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


class PatientWrite(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    date_of_birth: date
    gender: Gender
    phone: str
    blood_group: BloodGroup | None = None
    address: str | None = Field(default=None, max_length=500)
    emergency_contact_name: str | None = Field(default=None, max_length=120)
    emergency_contact_phone: str | None = None
    allergies: str | None = Field(default=None, max_length=2000)
    conditions: str | None = Field(default=None, max_length=2000)
    current_medications: str | None = Field(default=None, max_length=2000)
    abha_number: str | None = Field(default=None, max_length=30)
    abha_address: str | None = Field(default=None, max_length=60)

    @field_validator("abha_number")
    @classmethod
    def _abha_number(cls, v):
        return normalize_abha_number(v)

    @field_validator("abha_address")
    @classmethod
    def _abha_address(cls, v):
        return normalize_abha_address(v)

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = re.sub(r"\s+", " ", v.strip())
        if len(v) < 2:
            raise ValueError("Name is required.")
        return v

    @field_validator("date_of_birth")
    @classmethod
    def _dob(cls, v: date) -> date:
        from app.utils.dates import local_today

        today = local_today()
        if v > today:
            raise ValueError("Date of birth cannot be in the future.")
        if today.year - v.year > 130:
            raise ValueError("Date of birth is not plausible.")
        return v

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        return normalize_phone(v)

    @field_validator("emergency_contact_phone", mode="before")
    @classmethod
    def _em_phone(cls, v):
        v = _blank_to_none(v)
        return normalize_phone(v) if v else None

    @field_validator(
        "blood_group", "address", "emergency_contact_name", "allergies", "conditions",
        "current_medications", mode="before",
    )
    @classmethod
    def _blank(cls, v):
        return _blank_to_none(v)


class PatientCreate(PatientWrite):
    """Registration also records that the patient was told how their data is kept and agreed."""

    consent_confirmed: bool

    @field_validator("consent_confirmed")
    @classmethod
    def _consent(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Confirm that the patient has been informed and agrees to their record being kept.")
        return v


class PatientStats(BaseModel):
    visits: int
    reports: int
    prescriptions: int
    admissions: int
    documents: int


class PatientOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    patient_id: str
    full_name: str
    date_of_birth: date
    age: int
    gender: str
    phone: str
    blood_group: str | None
    address: str | None
    emergency_contact_name: str | None
    emergency_contact_phone: str | None
    allergies: str | None
    conditions: str | None
    current_medications: str | None
    abha_number: str | None = None
    abha_address: str | None = None
    consent_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class PatientAccess(BaseModel):
    """Why the viewer can (or can't) see this patient's clinical record."""
    clinical: bool
    via: str | None = None  # care | emergency | own | None
    expires_at: datetime | None = None
    can_break_glass: bool = False


class PatientDetail(PatientOut):
    stats: PatientStats
    last_visit: date | None
    access: PatientAccess | None = None


class PatientSummary(BaseModel):
    patient_id: str
    full_name: str
    age: int
    gender: str
    blood_group: str | None
    phone: str
    last_visit: date | None


class PatientPage(BaseModel):
    items: list[PatientSummary]
    page: int
    limit: int
    has_more: bool


class PatientLogin(BaseModel):
    patient_id: str = Field(min_length=3, max_length=30)
    date_of_birth: date
    phone_last4: str = Field(pattern=r"^\d{4}$")
