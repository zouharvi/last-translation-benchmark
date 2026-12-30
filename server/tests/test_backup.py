import asyncio
import importlib.util
import sqlite3
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace

import pytest


@pytest.fixture
def utils(tmp_path, monkeypatch):
    # Load the utility module without constructing the app's translation clients,
    # which require external SDKs and credentials. Use only synthetic configuration.
    path = Path(__file__).resolve().parents[1] / "utils.py"
    for name in ("config.toml", "config.template.toml"):
        (tmp_path / name).write_text('DB_PATH = "database.sqlite"\n', encoding="utf-8")
    monkeypatch.chdir(tmp_path)
    spec = importlib.util.spec_from_file_location("backup_test_utils", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_backup_includes_committed_wal_excludes_uncommitted(utils, tmp_path):
    source = tmp_path / "source # 数据.sqlite"
    target = tmp_path / "snapshot.sqlite"
    with closing(sqlite3.connect(source)) as writer:
        writer.execute("PRAGMA journal_mode=WAL")
        writer.execute("PRAGMA wal_autocheckpoint=0")
        writer.execute("CREATE TABLE records (value TEXT)")
        writer.commit()
        writer.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        main_before = source.read_bytes()

        writer.execute("INSERT INTO records VALUES ('committed')")
        writer.commit()
        writer.execute("INSERT INTO records VALUES ('uncommitted')")
        assert source.read_bytes() == main_before
        assert Path(str(source) + "-wal").stat().st_size > 0

        # A raw copy sees only the checkpointed main file and loses the commit.
        legacy = tmp_path / "raw-copy.sqlite"
        legacy.write_bytes(source.read_bytes())
        with closing(sqlite3.connect(legacy)) as copied:
            assert copied.execute("SELECT value FROM records").fetchall() == []

        utils.backup_database(str(source), str(target))

        assert source.read_bytes() == main_before
        assert writer.execute("SELECT value FROM records").fetchall() == [
            ("committed",),
            ("uncommitted",),
        ]
        writer.rollback()

    # The snapshot must be usable without copying any SQLite sidecars.
    restore_dir = tmp_path / "restore"
    restore_dir.mkdir()
    restored = restore_dir / "snapshot.sqlite"
    target.rename(restored)
    with closing(sqlite3.connect(restored)) as snapshot:
        assert snapshot.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        assert snapshot.execute("SELECT value FROM records").fetchall() == [
            ("committed",),
        ]
        assert snapshot.execute("PRAGMA journal_mode").fetchone() == ("delete",)
    assert set(restore_dir.iterdir()) == {restored}
    assert not list(tmp_path.glob(".db-backup-*"))


def test_missing_source_preserves_existing_backup(utils, tmp_path):
    target = tmp_path / "snapshot.sqlite"
    with closing(sqlite3.connect(target)) as old:
        old.execute("CREATE TABLE previous (value TEXT)")
        old.execute("INSERT INTO previous VALUES ('restore me')")
        old.commit()
    previous_contents = target.read_bytes()
    missing_source = tmp_path / "missing.sqlite"

    with pytest.raises(sqlite3.OperationalError):
        utils.backup_database(str(missing_source), str(target))

    assert not missing_source.exists()
    assert target.read_bytes() == previous_contents
    assert not list(tmp_path.glob(".db-backup-*"))


def test_failed_publication_preserves_existing_backup(utils, tmp_path, monkeypatch):
    source = tmp_path / "source.sqlite"
    target = tmp_path / "snapshot.sqlite"
    target.write_bytes(b"original backup")
    with closing(sqlite3.connect(source)) as db:
        db.execute("CREATE TABLE records (value TEXT)")

    def fail_replace(src, dst):
        with closing(sqlite3.connect(src)) as snapshot:
            assert snapshot.execute("PRAGMA integrity_check").fetchone() == ("ok",)
            assert snapshot.execute("SELECT * FROM records").fetchall() == []
        assert Path(src).parent == target.parent
        assert Path(dst) == target
        raise OSError("publication failed")

    monkeypatch.setattr(utils.os, "replace", fail_replace)
    with pytest.raises(OSError, match="publication failed"):
        utils.backup_database(str(source), str(target))

    assert target.read_bytes() == b"original backup"
    assert not list(tmp_path.glob(".db-backup-*"))


@pytest.mark.parametrize("has_source", [True, False])
def test_scheduler_bare_filename_and_sqlite_error(utils, tmp_path, monkeypatch, has_source):
    source = tmp_path / "database.sqlite"
    if has_source:
        with closing(sqlite3.connect(source)) as db:
            db.execute("CREATE TABLE records (value TEXT)")
    sleeps, logs = [], []

    async def sleep(delay):
        sleeps.append(delay)
        if len(sleeps) > 1:
            raise asyncio.CancelledError

    monkeypatch.setattr(
        utils,
        "asyncio",
        SimpleNamespace(sleep=sleep, to_thread=asyncio.to_thread, CancelledError=asyncio.CancelledError),
    )
    monkeypatch.setattr(utils, "log", logs.append)

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(utils.schedule_weekly_backup())

    outputs = list((tmp_path / "backups").iterdir())
    assert len(outputs) == int(has_source)
    assert sleeps[0] > 0
    if has_source:
        assert any("Database backup created" in msg for msg in logs)
        with closing(sqlite3.connect(outputs[0])) as snapshot:
            assert snapshot.execute("SELECT * FROM records").fetchall() == []
    else:
        assert sleeps[-1] == 60
        assert any("Error in backup schedule loop" in msg for msg in logs)
        assert not any("Database backup created" in msg for msg in logs)
