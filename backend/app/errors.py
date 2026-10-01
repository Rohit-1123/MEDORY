from typing import Any


class AppError(Exception):
    """Raised by services; rendered as {"error": CODE, "message": ...}."""

    def __init__(self, status_code: int, error: str, message: str, details: Any = None):
        super().__init__(message)
        self.status_code = status_code
        self.error = error
        self.message = message
        self.details = details


def not_found(error: str, message: str) -> AppError:
    return AppError(404, error, message)


def bad_request(error: str, message: str) -> AppError:
    return AppError(400, error, message)
