import boto3
from botocore.config import Config

from app.storage.base import StorageBackend


class S3Storage(StorageBackend):
    """Cloudflare R2 (or any S3-compatible store)."""

    name = "r2"

    def __init__(self, endpoint: str, access_key_id: str, secret_access_key: str, bucket: str):
        self.bucket = bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=access_key_id,
            aws_secret_access_key=secret_access_key,
            region_name="auto",
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def read(self, key: str) -> tuple[bytes, str] | None:
        try:
            obj = self.client.get_object(Bucket=self.bucket, Key=key)
        except self.client.exceptions.NoSuchKey:
            return None
        return obj["Body"].read(), obj.get("ContentType", "application/octet-stream")

    def signed_url(self, key, *, filename, content_type, download, ttl_seconds):
        # Objects are encrypted by the app, so a direct bucket URL would serve ciphertext: always stream instead.
        return None
