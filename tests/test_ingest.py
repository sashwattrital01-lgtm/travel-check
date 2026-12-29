import csv
import hashlib
import io
from datetime import datetime
from unittest.mock import Mock
from zipfile import ZIP_DEFLATED, ZipFile

import duckdb
import pytest

import ingest


def event(event_id, ok=True, ato=False, **extra):
    fields = {
        "index": event_id,
        "Login Timestamp": "2020-02-03 12:43:30.772",
        "User ID": -4324475583306591935,
        "IP Address": "192.0.2.1",
        "Country": " no ",
        "City": "  By, β  ",
        "Device Type": "Mobile",
        "User Agent String": 'Example, "quoted" agent',
        "Login Successful": ok,
        "Is Attack IP": True,
        "Is Account Takeover": ato,
        **extra,
    }
    return [fields.get(name) for name in ingest.COLUMNS]


def bundle(monkeypatch, rows, header=ingest.COLUMNS):
    csv_content = io.StringIO(newline="")
    csv.writer(csv_content, lineterminator="\n").writerows([header, *rows])
    archive = io.BytesIO()
    with (
        ZipFile(archive, "w", ZIP_DEFLATED) as z,
        z.open("rba-dataset.csv", "w", force_zip64=True) as member,
    ):
        member.write(csv_content.getvalue().encode())
    data = archive.getvalue()
    monkeypatch.setattr(ingest, "MD5", hashlib.md5(data).hexdigest())
    monkeypatch.setattr(ingest, "SIZE", len(data))
    return data


def install(tmp_path, data):
    raw = tmp_path / "raw"
    raw.mkdir()
    (raw / "rba-dataset.zip").write_bytes(data)


def test_extract_zip64_and_project_only_required_fields(tmp_path, monkeypatch):
    data = bundle(
        monkeypatch,
        [
            event(2, ato=True, **{"Country": "-", "City": " ", "Device Type": "unknown"}),
            event(1, ok=False, ato=True),
            event(0),
            event(3, ok=False),
        ],
    )
    install(tmp_path, data)
    summary = ingest.build(tmp_path, offline=True)
    assert summary == {
        "version": ingest.VERSION,
        "archive_md5": ingest.MD5,
        "parquet_sha256": ingest.digest(tmp_path / "logins.parquet", "sha256"),
        "attempted": 4,
        "successful": 2,
        "failed": 2,
        "successful_ato": 1,
        "failed_ato": 1,
        "rejected": 0,
    }
    assert sorted(p.name for p in tmp_path.iterdir()) == ["ingestion.json", "logins.parquet", "raw"]
    with duckdb.connect() as db:
        result = db.read_parquet(str(tmp_path / "logins.parquet"))
        assert result.columns == ["event_id", "ts", "uid", "country", "city", "device", "ato"]
        assert [str(t) for t in result.types] == [
            "BIGINT",
            "TIMESTAMP",
            "BIGINT",
            "VARCHAR",
            "VARCHAR",
            "VARCHAR",
            "BOOLEAN",
        ]
        stamp = datetime(2020, 2, 3, 12, 43, 30, 772000)
        assert result.fetchall() == [
            (0, stamp, -4324475583306591935, "NO", "By, β", "mobile", False),
            (2, stamp, -4324475583306591935, None, None, None, True),
        ]


def test_download_retries_then_verified_reuse_and_repair(tmp_path, monkeypatch):
    data = bundle(monkeypatch, [event(0)])
    get = Mock(side_effect=[TimeoutError(), io.BytesIO(b"partial"), io.BytesIO(data)])
    monkeypatch.setattr(ingest.urllib.request, "urlopen", get)
    monkeypatch.setattr(ingest.time, "sleep", lambda seconds: None)
    normalize = Mock(wraps=ingest.normalize)
    monkeypatch.setattr(ingest, "normalize", normalize)
    summary = ingest.build(tmp_path)
    assert get.call_count == 3
    assert ingest.build(tmp_path) == summary
    normalize.assert_called_once()
    (tmp_path / "logins.parquet").write_bytes(b"bad")
    assert ingest.build(tmp_path, offline=True) == summary
    assert normalize.call_count == 2


def test_bad_local_archive_preserved(tmp_path):
    with pytest.raises(FileNotFoundError):
        ingest.build(tmp_path, offline=True)
    path = tmp_path / "raw" / "rba-dataset.zip"
    path.write_bytes(b"truncated")
    with pytest.raises(ValueError, match="checksum"):
        ingest.build(tmp_path)
    assert path.read_bytes() == b"truncated"


@pytest.mark.parametrize(
    "extra",
    [
        {"Login Timestamp": ""},
        {"Login Successful": "unknown"},
        {"Is Account Takeover": ""},
        {"User ID": "42.2"},
        {"index": "-"},
    ],
)
def test_reject_invalid_rows_without_installing_partial_results(tmp_path, monkeypatch, extra):
    install(tmp_path, bundle(monkeypatch, [event(0), event(1, **extra)]))
    with pytest.raises(ValueError, match="'rejected': 1"):
        ingest.build(tmp_path, offline=True)
    assert not (tmp_path / "logins.parquet").exists()


def test_column_drift_stops_ingestion(tmp_path, monkeypatch):
    install(tmp_path, bundle(monkeypatch, [event(0)], header=ingest.COLUMNS[::-1]))
    with pytest.raises(ValueError, match="header"):
        ingest.build(tmp_path, offline=True)
