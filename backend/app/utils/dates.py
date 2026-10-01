from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from app.config import get_settings


def utcnow() -> datetime:
    """Naive UTC timestamp (stored that way in every table)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def local_today() -> date:
    return datetime.now(ZoneInfo(get_settings().timezone)).date()


def today_bounds_utc() -> tuple[datetime, datetime]:
    """[start, end) of the current local day, expressed as naive UTC."""
    tz = ZoneInfo(get_settings().timezone)
    start_local = datetime.combine(local_today(), time.min, tzinfo=tz)
    end_local = start_local + timedelta(days=1)
    to_utc = lambda d: d.astimezone(timezone.utc).replace(tzinfo=None)  # noqa: E731
    return to_utc(start_local), to_utc(end_local)


def age_from(dob: date, today: date | None = None) -> int:
    today = today or local_today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
