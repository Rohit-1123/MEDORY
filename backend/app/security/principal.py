from dataclasses import dataclass
from typing import Annotated

from pydantic import StringConstraints

from app.models import AuthSession, User

# Least privilege: each role gets only what its job needs.
_CLINICAL = {"record:read", "record:write", "document:read", "document:write"}
ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    "admin": frozenset({
        "patient:read", "patient:write", "patient:delete", "record:read", "record:write", "record:delete",
        "document:read", "document:write", "document:delete", "dashboard:read", "audit:read", "user:manage",
        "careteam:manage", "record:restore",
    }),
    "doctor": frozenset({
        "patient:read", "patient:write", "record:read", "record:write", "record:delete",
        "document:read", "document:write", "document:delete", "dashboard:read", "careteam:manage", "breakglass",
    }),
    "nurse": frozenset({"patient:read", "patient:write", "dashboard:read", "breakglass", *_CLINICAL}),
    # Front desk: demographics and registration only. No clinical content.
    # Front desk also admits patients and books appointments, so it assigns care teams (without seeing records).
    "receptionist": frozenset({"patient:read", "patient:write", "dashboard:read", "careteam:manage"}),
}
ROLES = tuple(ROLE_PERMISSIONS)
StaffName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]


@dataclass
class Principal:
    kind: str  # staff | patient
    session: AuthSession
    user: User | None = None
    patient_id: str | None = None

    @property
    def permissions(self) -> frozenset[str]:
        return ROLE_PERMISSIONS.get(self.user.role, frozenset()) if self.user else frozenset()

    def can(self, permission: str) -> bool:
        return permission in self.permissions

    @property
    def actor_id(self) -> str:
        return str(self.user.id) if self.user else (self.patient_id or "")

    @property
    def display(self) -> str:
        """Shown in clinical history (amendments, deletions): name and role, no email."""
        return f"{self.user.name} ({self.user.role})" if self.user else "Patient"

    @property
    def label(self) -> str:
        # 200 = the audit/grant columns. Longer labels make PostgreSQL refuse the row, losing the audit entry.
        return f"{self.user.name} <{self.user.email}> [{self.user.role}]"[:200] if self.user else f"patient {self.patient_id}"
