"""Sync only the three reviewed UI illustrations to a selected OSS bucket."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import ssl

import alibabacloud_oss_v2 as oss
import pymysql

ROOT = Path(__file__).resolve().parents[1]
FILES = ("arrival.svg", "door.svg", "mark.svg")


def database():
    # Local bootstrap account only. Do not accept arbitrary hosts from the command line.
    config = (ROOT / "config/application-mysql.properties").read_text()
    props = dict(line.split("=", 1) for line in config.splitlines() if "=" in line)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    tls.check_hostname = False
    tls.verify_mode = ssl.CERT_NONE  # Same as Connector/J REQUIRED on the loopback container.
    return pymysql.connect(host="127.0.0.1", port=3306, database="indoorpath",
                           user=props["spring.datasource.username"],
                           password=props["spring.datasource.password"],
                           charset="utf8mb4", ssl=tls, read_timeout=10)


def manifest(connection, frontend):
    items = []
    with connection.cursor() as cursor:
        for name in FILES:
            path = "/static/guide/" + name
            data = (frontend / "src/static/guide" / name).read_bytes()
            sha = hashlib.sha256(data).hexdigest()
            key = f"indoorpath/guide/{sha}/{name}"
            cursor.execute("SELECT sha256, byte_count, oss_key, mime_type, oss_bucket, oss_region "
                           "FROM static_asset WHERE asset_path=%s", (path,))
            row = cursor.fetchone()
            if not row or row[:4] != (sha, len(data), key, "image/svg+xml"):
                raise ValueError(f"{path} differs from the database manifest")
            items.append((path, key, sha, data, row[4:]))
    return items


def upload(client, bucket, key, data):
    try:
        client.put_object(oss.models.PutObjectRequest(
            bucket=bucket, key=key, body=data, content_type="image/svg+xml",
            cache_control="max-age=31536000, immutable", forbid_overwrite=True))
    except oss.exceptions.OperationError as exc:
        if getattr(exc.unwrap(), "code", None) != "FileAlreadyExists":
            raise
    remote = client.get_object(oss.models.GetObjectRequest(bucket=bucket, key=key))
    if remote.body.read() != data:
        raise ValueError("Remote object verification failed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--frontend", type=Path, default=ROOT.parent / "IndoorPath")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    with database() as connection:
        items = manifest(connection, args.frontend)
        connection.commit()
        for path, key, sha, data, destination in items:
            print(path, len(data), key, "uploaded" if destination[0] else "pending")
        if not args.apply:
            return
        bucket = os.environ["OSS_BUCKET"]
        region = os.environ["OSS_REGION"]
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", bucket) or not re.fullmatch(r"[a-z0-9-]+", region):
            raise ValueError("Invalid OSS target")
        if any(dest not in [(None, None), (bucket, region)] for *_, dest in items):
            raise ValueError("Manifest already references a different bucket")
        config = oss.config.load_default()
        config.region = region
        config.credentials_provider = oss.credentials.EnvironmentVariableCredentialsProvider()
        client = oss.Client(config)
        for path, key, sha, data, destination in items:
            upload(client, bucket, key, data)
            if destination[0] is None:
                with connection.cursor() as cursor:
                    cursor.execute("UPDATE static_asset SET oss_bucket=%s, oss_region=%s, "
                                   "uploaded_at=UTC_TIMESTAMP(6) WHERE asset_path=%s AND sha256=%s "
                                   "AND oss_key=%s AND uploaded_at IS NULL", (bucket, region, path, sha, key))
                    if cursor.rowcount != 1:
                        raise RuntimeError("Manifest changed during upload")
                connection.commit()
            print("Verified", path)


if __name__ == "__main__":
    try:
        main()
    except oss.exceptions.OperationError as exc:
        raise SystemExit("OSS request failed: " + str(getattr(exc.unwrap(), "code", "transport error"))) from None
