"""Create a consistent SQLite snapshot or restore one into a fresh data directory."""
import argparse
import os
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

REQUIRED = {"rooms": {"id","edit","view","rev","focus","focus_time"},
            "entries": {"room","key","body","rev"}, "receipts": {"room","batch"}}


def snapshot(source, destination):
    if not source.is_file():
        raise ValueError(f"Database does not exist: {source}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() or any(Path(str(destination) + tail).exists() for tail in ("-wal","-shm","-journal")):
        raise ValueError(f"Choose a fresh destination: {destination}")
    fd, name = tempfile.mkstemp(prefix=".chalkline-", dir=destination.parent)
    os.close(fd)
    temp = Path(name)
    try:
        with closing(sqlite3.connect(source.resolve().as_uri()+"?mode=ro", uri=True)) as src, closing(sqlite3.connect(temp)) as dst:
            src.backup(dst, pages=256)
            dst.execute("PRAGMA journal_mode=DELETE")
            if dst.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("The SQLite integrity check failed.")
            for table, columns in REQUIRED.items():
                if not columns <= {row[1] for row in dst.execute(f"PRAGMA table_info({table})")}:
                    raise ValueError("File is not a Chalkline database.")
        os.link(temp, destination)  # Atomic publication, including a concurrent restore attempt.
    finally:
        temp.unlink(missing_ok=True)


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=["backup","restore"])
    parser.add_argument("file", type=Path, help="Snapshot path")
    parser.add_argument("--data-dir", type=Path, default=Path(os.getenv("DATA_DIR", Path(__file__).parent / "data")))
    args=parser.parse_args()
    database=args.data_dir/"chalkline.sqlite3"
    try:
        if args.operation=="backup":
            snapshot(database,args.file)
        else:
            snapshot(args.file,database)
        print("Verified snapshot." if args.operation=="backup" else "Restored shared boards and invite credentials.")
    except (OSError, ValueError, sqlite3.Error) as exc:
        sys.exit(str(exc))

