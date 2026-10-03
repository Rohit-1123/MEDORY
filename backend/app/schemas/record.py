import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.document import DocumentOut

RecordType = Literal["consultation", "prescription", "lab_report", "admission", "document"]
DETAIL_TYPES = ("consultation", "prescription", "lab_report", "admission")

_DURATION_WORDS = {"ongoing", "continuous", "continuing", "lifelong", "as needed", "sos", "prn"}


def _clean(value):
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


class _Cleaned(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def _strip_blanks(cls, data):
        if isinstance(data, dict):
            return {k: _clean(v) for k, v in data.items()}
        return data


# ---- detail payloads -------------------------------------------------------------------------

class ConsultationIn(_Cleaned):
    symptoms: str | None = Field(default=None, max_length=4000)
    diagnosis: str | None = Field(default=None, max_length=4000)
    clinical_notes: str | None = Field(default=None, max_length=8000)
    follow_up: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def _needs_content(self):
        if not (self.symptoms or self.diagnosis):
            raise ValueError("Enter symptoms or a diagnosis.")
        return self


class MedicineIn(_Cleaned):
    name: str = Field(min_length=1, max_length=160)
    dosage: str = Field(min_length=1, max_length=80)
    frequency: str | None = Field(default=None, max_length=80)
    duration: str | None = Field(default=None, max_length=60)
    instructions: str | None = Field(default=None, max_length=200)

    @field_validator("duration")
    @classmethod
    def _duration(cls, v):
        if v and not re.search(r"\d", v) and v.lower() not in _DURATION_WORDS:
            raise ValueError("Duration should look like '5 days', '2 weeks' or 'ongoing'.")
        return v


class PrescriptionIn(_Cleaned):
    notes: str | None = Field(default=None, max_length=4000)
    medicines: list[MedicineIn] = Field(min_length=1, max_length=50)


class LabResultIn(_Cleaned):
    name: str = Field(min_length=1, max_length=120)
    value: str = Field(min_length=1, max_length=120)
    reference: str | None = Field(default=None, max_length=120)


class LabReportIn(_Cleaned):
    laboratory_name: str | None = Field(default=None, max_length=160)
    test_name: str | None = Field(default=None, max_length=160)
    results: list[LabResultIn] = Field(default_factory=list, max_length=100)
    notes: str | None = Field(default=None, max_length=4000)


class AdmissionIn(_Cleaned):
    admission_date: date
    discharge_date: date | None = None
    reason: str | None = Field(default=None, max_length=2000)
    diagnosis: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def _order(self):
        if self.discharge_date and self.discharge_date < self.admission_date:
            raise ValueError("Discharge date cannot be before the admission date.")
        return self


# ---- record payloads -------------------------------------------------------------------------

class RecordBase(_Cleaned):
    record_date: date
    title: str | None = Field(default=None, max_length=200)
    doctor_name: str | None = Field(default=None, max_length=120)
    department: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=4000)
    consultation: ConsultationIn | None = None
    prescription: PrescriptionIn | None = None
    lab_report: LabReportIn | None = None
    admission: AdmissionIn | None = None

    @field_validator("record_date")
    @classmethod
    def _not_future(cls, v: date) -> date:
        from datetime import timedelta

        from app.utils.dates import local_today

        if v > local_today() + timedelta(days=1):
            raise ValueError("Record date cannot be in the future.")
        return v


class RecordCreate(RecordBase):
    patient_id: str = Field(min_length=3, max_length=30)
    record_type: RecordType

    @model_validator(mode="after")
    def _detail_present(self):
        if self.record_type in DETAIL_TYPES and getattr(self, self.record_type) is None:
            raise ValueError(f"'{self.record_type}' details are required for a {self.record_type} record.")
        if self.record_type == "document" and not (self.title or "").strip():
            raise ValueError("A document record needs a title.")
        return self


class RecordUpdate(RecordBase):
    """record_type and patient_id are immutable; send the detail block matching the record's type."""

    # Why the record is being amended; kept with the previous version in the amendment history.
    amend_reason: str | None = Field(default=None, max_length=300)


class RecordVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    version: int
    action: str
    at: datetime
    by: str
    reason: str | None
    snapshot: dict


# ---- output ----------------------------------------------------------------------------------

class _Orm(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ConsultationOut(_Orm):
    symptoms: str | None
    diagnosis: str | None
    clinical_notes: str | None
    follow_up: str | None


class MedicineOut(_Orm):
    id: int
    name: str
    dosage: str
    frequency: str | None
    duration: str | None
    instructions: str | None


class PrescriptionOut(_Orm):
    doctor_name: str | None
    notes: str | None
    medicines: list[MedicineOut]


class LabResultOut(BaseModel):
    name: str
    value: str
    reference: str | None = None


class LabReportOut(_Orm):
    laboratory_name: str | None
    test_name: str | None
    results: list[LabResultOut] = Field(default_factory=list)
    notes: str | None

    @field_validator("results", mode="before")
    @classmethod
    def _none_to_list(cls, v):
        return v or []


class AdmissionOut(_Orm):
    admission_date: date
    discharge_date: date | None
    department: str | None
    reason: str | None
    diagnosis: str | None
    doctor_name: str | None


class RecordOut(_Orm):
    id: int
    patient_id: str
    patient_name: str | None = None
    record_type: str
    title: str
    record_date: date
    doctor_name: str | None
    department: str | None
    description: str | None
    created_at: datetime
    updated_at: datetime
    consultation: ConsultationOut | None = None
    prescription: PrescriptionOut | None = None
    lab_report: LabReportOut | None = None
    admission: AdmissionOut | None = None
    documents: list[DocumentOut] = Field(default_factory=list)


class TimelineItem(BaseModel):
    id: int
    patient_id: str
    patient_name: str | None = None
    record_type: str
    title: str
    record_date: date
    doctor_name: str | None
    department: str | None
    summary: str | None
    medicine_count: int = 0
    document_count: int = 0
    created_at: datetime


class TimelinePage(BaseModel):
    items: list[TimelineItem]
    page: int
    limit: int
    has_more: bool


class DashboardStats(BaseModel):
    total_patients: int
    new_patients_today: int
    records_today: int
    visits_today: int
    reports_today: int
    admissions_today: int
    recent_activity: list[TimelineItem]
