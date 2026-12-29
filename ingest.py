"""Build the private successful-sign-in table from the published RBA archive."""

import argparse
import csv
import hashlib
import json
import shutil
import tempfile
import time
import urllib.request
import zipfile
from http.client import IncompleteRead
from pathlib import Path

import duckdb

URL = "https://zenodo.org/records/6782156/files/rba-dataset.zip?download=1"
SIZE = 1_093_700_330
MD5 = "cc1b1078b3929650e6c08678caffcc57"
VERSION = 1
COLUMNS = (
    "index",
    "Login Timestamp",
    "User ID",
    "Round-Trip Time [ms]",
    "IP Address",
    "Country",
    "Region",
    "City",
    "ASN",
    "User Agent String",
    "Browser Name and Version",
    "OS Name and Version",
    "Device Type",
    "Login Successful",
    "Is Attack IP",
    "Is Account Takeover",
)


def digest(path: Path, algorithm: str) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, algorithm).hexdigest()


def check_archive(path: Path) -> None:
    # Compare the file with Zenodo's published transfer checksum.
    if path.stat().st_size != SIZE or digest(path, "md5") != MD5:
        raise ValueError(f"Size or checksum mismatch for {path.name}")


def acquire(directory: Path, offline: bool) -> Path:
    """Use a verified local archive or atomically install a checked download."""
    directory.mkdir(exist_ok=True, parents=True)
    archive = directory / "rba-dataset.zip"
    if archive.exists():
        check_archive(archive)
        return archive
    if offline:
        raise FileNotFoundError(f"Offline mode requires {archive}")
    with tempfile.TemporaryDirectory(dir=directory) as temp:
        part = Path(temp) / "download.part"
        for attempt in range(3):
            try:
                with urllib.request.urlopen(URL, timeout=90) as response, part.open("wb") as out:
                    shutil.copyfileobj(response, out, length=1024 * 1024)
                check_archive(part)
                break
            except (OSError, IncompleteRead, ValueError):
                if attempt == 2:
                    raise
                time.sleep(2 ** (attempt + 1))
        part.replace(archive)
    return archive


def normalize(source: Path, target: Path) -> dict[str, int]:
    """Parse strictly in DuckDB. Never infer the signed account key as a float."""
    with source.open(encoding="utf-8-sig", newline="") as stream:
        if tuple(next(csv.reader(stream), ())) != COLUMNS:
            raise ValueError("Unexpected RBA header")

    with duckdb.connect(str(target.parent / "stage.duckdb")) as db:
        db.execute("SET memory_limit = '2GB'")
        db.execute("SET threads = 4")
        db.read_csv(
            str(source),
            header=True,
            auto_detect=False,
            columns=dict.fromkeys(COLUMNS, "VARCHAR"),
            delimiter=",",
            quotechar='"',
            escapechar='"',
            strict_mode=True,
        ).create_view("raw")
        db.execute("""
            CREATE MACRO category(v) AS
              CASE WHEN lower(trim(v)) NOT IN ('', '-', 'unknown') THEN trim(v) END;
            CREATE MACRO flag(v) AS
              CASE lower(trim(v)) WHEN 'true' THEN true WHEN 'false' THEN false END;
            CREATE TABLE parsed AS SELECT
              CASE WHEN regexp_full_match("index", '[0-9]+')
                   THEN try_cast("index" AS BIGINT) END AS event_id,
              try_cast("Login Timestamp" AS TIMESTAMP) AS ts,
              CASE WHEN regexp_full_match("User ID", '-?[0-9]+')
                   THEN try_cast("User ID" AS BIGINT) END AS uid,
              upper(category("Country")) AS country,
              category("City") AS city,
              lower(category("Device Type")) AS device,
              flag("Is Account Takeover") AS ato,
              flag("Login Successful") AS ok
            FROM raw
        """)
        row = db.execute("""
            SELECT count(*) AS attempted,
                   count(*) FILTER (WHERE ok) AS successful,
                   count(*) FILTER (WHERE NOT ok) AS failed,
                   count(*) FILTER (WHERE ok AND ato) AS successful_ato,
                   count(*) FILTER (WHERE NOT ok AND ato) AS failed_ato,
                   count(*) FILTER (WHERE event_id IS NULL OR uid IS NULL OR ts IS NULL
                       OR NOT isfinite(ts) OR ok IS NULL OR ato IS NULL) AS rejected
            FROM parsed
        """).fetchone()
        counts = dict(zip([col[0] for col in db.description], row, strict=True))
        if counts["rejected"] or not counts["successful"]:
            raise ValueError(f"Unusable sign-in records. Counts: {counts}")

        db.sql("""
            SELECT event_id, ts, uid, country, city, device, ato
            FROM parsed WHERE ok ORDER BY event_id
        """).write_parquet(str(target), compression="zstd")
        if db.read_parquet(str(target)).count("*").fetchone()[0] != counts["successful"]:
            raise ValueError("Output row count differs from successful sign-ins")
        return counts


def build(directory: Path, *, offline: bool = False, force: bool = False) -> dict:
    archive = acquire(directory / "raw", offline)
    parquet = directory / "logins.parquet"
    metadata = directory / "ingestion.json"
    if not force and parquet.is_file() and metadata.is_file():
        try:
            cached = json.loads(metadata.read_text(encoding="utf-8"))
            if (
                cached["version"] == VERSION
                and cached["archive_md5"] == MD5
                and cached["parquet_sha256"] == digest(parquet, "sha256")
            ):
                return cached
        except (ValueError, KeyError, TypeError):
            pass  # Incomplete cache metadata. Rebuild from the verified archive.

    # Keep the CSV, staging database and spill files inside the ignored data directory.
    with tempfile.TemporaryDirectory(dir=directory) as temp:
        work = Path(temp)
        source = work / "rba-dataset.csv"
        with (
            zipfile.ZipFile(archive) as bundle,
            bundle.open(source.name) as member,
            source.open("wb") as out,
        ):
            shutil.copyfileobj(member, out, length=1024 * 1024)
        target = work / parquet.name
        counts = normalize(source, target)
        result = {
            "version": VERSION,
            "archive_md5": MD5,
            "parquet_sha256": digest(target, "sha256"),
            **counts,
        }
        manifest = work / metadata.name
        manifest.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        target.replace(parquet)
        manifest.replace(metadata)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="Require a verified cached archive")
    parser.add_argument("--force", action="store_true", help="Rebuild even if the Parquet is valid")
    args = parser.parse_args()
    print(json.dumps(build(Path("data"), offline=args.offline, force=args.force), indent=2))
