from abc import ABC, abstractmethod


class StorageBackend(ABC):
    """Private object storage. Nothing is ever publicly readable."""

    name: str = "abstract"

    @abstractmethod
    def put(self, key: str, data: bytes, content_type: str) -> None: ...

    @abstractmethod
    def delete(self, key: str) -> None: ...

    def read(self, key: str) -> tuple[bytes, str] | None:
        """Bytes + content type for backends the app streams itself (database)."""
        return None

    @abstractmethod
    def signed_url(
        self, key: str, *, filename: str, content_type: str, download: bool, ttl_seconds: int
    ) -> str | None:
        """Short-lived direct URL (S3/R2), or None when the app must stream the file itself."""
