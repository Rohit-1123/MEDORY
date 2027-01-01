"""Sample patients used by the seed script and by demo mode."""
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Patient
from app.schemas.patient import PatientCreate
from app.schemas.record import RecordCreate
from app.security import access
from app.services import consent_service, patient_service, record_service

DEMO_SOURCE = "Demo data"  # marks sample patients (consent_by), so demo access never reaches anyone else

DEMO = [
    (
        dict(full_name="Rohit Kumar", date_of_birth="2006-03-14", gender="Male", phone="9876543210", blood_group="O+",
             allergies="", conditions="Asthma", current_medications="Salbutamol inhaler\nCetirizine 10 mg",
             address="12 MG Road, Bengaluru", emergency_contact_name="Sunita Kumar", emergency_contact_phone="9876500000"),
        [
            ("consultation", "2026-08-14", "Dr. Sharma", "General Medicine", dict(consultation=dict(
                symptoms="Wheezing, shortness of breath", diagnosis="Respiratory infection"))),
            ("admission", "2026-08-12", "Dr. Sharma", "General Medicine", dict(admission=dict(
                admission_date="2026-08-12", discharge_date="2026-08-16", reason="Respiratory symptoms",
                diagnosis="Asthma exacerbation"))),
            ("lab_report", "2026-09-21", "Dr. Sharma", None, dict(title="Blood Report", lab_report=dict(
                laboratory_name="ABC Diagnostics", test_name="Complete Blood Count", results=[
                    dict(name="Hemoglobin", value="13.8 g/dL", reference="13.0 - 17.0"),
                    dict(name="WBC", value="7,200 /µL", reference="4,000 - 11,000"),
                    dict(name="Platelets", value="250,000 /µL", reference="150,000 - 410,000")]))),
            ("prescription", "2026-09-25", "Dr. Sharma", "General Medicine", dict(prescription=dict(medicines=[
                dict(name="Paracetamol", dosage="500 mg", frequency="Twice daily", duration="5 days", instructions="After food")]))),
            ("consultation", "2026-09-29", "Dr. Sharma", "General Medicine", dict(consultation=dict(
                symptoms="Fever\nCough", diagnosis="Viral infection",
                clinical_notes="Patient reported symptoms for three days.", follow_up="Review after five days."))),
            ("prescription", "2026-09-29", "Dr. Sharma", "General Medicine", dict(prescription=dict(medicines=[
                dict(name="Paracetamol", dosage="500 mg", frequency="Twice daily", duration="5 days", instructions="After food"),
                dict(name="Cetirizine", dosage="10 mg", frequency="Once daily", duration="5 days", instructions="At night")]))),
        ],
    ),
    (dict(full_name="Rohit Sharma", date_of_birth="2002-05-02", gender="Male", phone="9123456780", blood_group="B+",
          allergies="Penicillin", conditions="", current_medications=""),
     [("consultation", "2026-09-22", "Dr. Rao", "Orthopaedics", dict(consultation=dict(
         symptoms="Knee pain", diagnosis="Ligament strain")))]),
    (dict(full_name="Ananya Sharma", date_of_birth="1994-11-21", gender="Female", phone="9988776655", blood_group="A+",
          allergies="", conditions="Hypothyroidism", current_medications="Thyroxine 50 mcg"), []),
]


def seed_demo_patients(db: Session) -> bool:
    """Creates the sample patients if the database has none. Returns True when it added them."""
    if db.scalar(select(func.count()).select_from(Patient)):
        return False
    for pdata, records in DEMO:
        patient = patient_service.create_patient(db, PatientCreate(**pdata, consent_confirmed=True), consent_by=DEMO_SOURCE)
        consent_service.record(db, patient.patient_id, "treatment", "grant", actor_kind="system", actor_label=DEMO_SOURCE)
        for rtype, rdate, doctor, dept, extra in records:
            record_service.create_record(
                db,
                RecordCreate(patient_id=patient.patient_id, record_type=rtype, record_date=date.fromisoformat(rdate),
                             doctor_name=doctor, department=dept, **extra),
            )
    return True


def assign_demo_user(db: Session, user_id: int) -> None:
    """The demo account is on the sample patients' care teams (only theirs), so the demo shows full records."""
    for pid in db.scalars(select(Patient.patient_id).where(Patient.consent_by == DEMO_SOURCE)):
        if access.active_grant(db, user_id, pid) is None:
            access.grant(db, user_id=user_id, patient_id=pid, kind="care", granted_by="Demo mode", reason="Demo")
