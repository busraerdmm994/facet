"""Electron ile konuşan motor süreci: stdin'den JSON satırı komut alır, stdout'a JSON satırı olay yazar.

Komutlar:
  {"id": "...", "cmd": "ping"}
  {"id": "...", "cmd": "run", "source": "...", "kind": "folder|video", "settings": {...}}
  {"id": "...", "cmd": "lab", "root": "...", "detectors": [...], "embedders": [...], "reducers": [...]}
  {"id": "...", "cmd": "export", "mode": "folders|report", "dest": "...", "session": {...}}
  {"id": "...", "cmd": "cancel", "target": "<iş id>"}

Olaylar: {"id", "type": "progress"|"result"|"error"|"cancelled", ...}
"""

from __future__ import annotations

import csv
import json
import shutil
import sys
import threading
import traceback
from pathlib import Path

from .config import PipelineSettings
from .evaluate import run_lab
from .pipeline import Cancelled, run

_out = sys.stdout
# Kütüphanelerin print çıktıları protokolü bozmasın.
sys.stdout = sys.stderr
_lock = threading.Lock()
_jobs: dict[str, threading.Event] = {}

SETTING_KEYS = {
    "detector": "detector",
    "recognizer": "recognizer",
    "reducer": "reducer",
    "minClusterSize": "min_cluster_size",
    "minSamples": "min_samples",
    "qualityThreshold": "quality_threshold",
    "lightCorrection": "light_correction",
    "framesPerSecond": "frames_per_second",
    "thresholdStep": "threshold_step",
}


def send(event: dict) -> None:
    line = json.dumps(event, ensure_ascii=False)
    with _lock:
        _out.write(line + "\n")
        _out.flush()


def to_settings(raw: dict) -> PipelineSettings:
    return PipelineSettings(**{SETTING_KEYS[k]: v for k, v in raw.items() if k in SETTING_KEYS})


def safe_name(name: str) -> str:
    bad = '<>:"/\\|?*'
    cleaned = "".join("_" if c in bad else c for c in name).strip().rstrip(".")
    return cleaned or "Adsız"


def export(job: dict) -> dict:
    session = job["session"]
    dest = Path(job["dest"])
    dest.mkdir(parents=True, exist_ok=True)
    people = session["people"]
    if job["mode"] == "folders":
        copied = 0
        for i, p in enumerate(people):
            folder = dest / safe_name(p.get("name") or f"Kişi {i + 1}")
            folder.mkdir(exist_ok=True)
            for src in p["sources"]:
                target = folder / Path(src).name
                if not target.exists():
                    shutil.copy2(src, target)
                    copied += 1
        return {"dest": str(dest), "files": copied, "folders": len(people)}

    # Rapor: kişi başına özet CSV ve tüm sonucu içeren JSON
    base = safe_name(session.get("name") or "facet")
    with open(dest / f"{base}.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Kişi", "Yüz sayısı", "Fotoğraf sayısı", "Ekran süresi (sn)", "Görünme aralıkları"])
        for i, p in enumerate(people):
            screen = sum(e - s for s, e in p.get("appearances", []))
            spans = ", ".join(f"{s:.1f}-{e:.1f}" for s, e in p.get("appearances", []))
            w.writerow([p.get("name") or f"Kişi {i + 1}", p["faceCount"], len(p["sources"]), round(screen, 1), spans])
    slim = {k: v for k, v in session.items() if k not in ("map", "unmatchedThumbs", "review", "reviewDone", "aliases")}
    slim["people"] = [{k: v for k, v in p.items() if k != "thumbs"} for p in people]
    (dest / f"{base}.json").write_text(json.dumps(slim, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"dest": str(dest), "files": 2}


def handle(job: dict) -> None:
    jid = job["id"]
    cancel = _jobs.setdefault(jid, threading.Event())

    def emit(ev: dict) -> None:
        send({"id": jid, **ev})

    try:
        cmd = job["cmd"]
        if cmd == "run":
            result = run(job["source"], job["kind"], to_settings(job.get("settings", {})), emit, cancel)
        elif cmd == "lab":
            result = run_lab(job["root"], job["detectors"], job["embedders"], job["reducers"], emit, cancel)
        elif cmd == "export":
            result = export(job)
        else:
            raise ValueError(f"bilinmeyen komut: {cmd}")
        send({"id": jid, "type": "result", "result": result})
    except Cancelled:
        send({"id": jid, "type": "cancelled"})
    except Exception as exc:  # noqa: BLE001 - hata arayüze iletilir
        traceback.print_exc(file=sys.stderr)
        send({"id": jid, "type": "error", "message": str(exc)})
    finally:
        _jobs.pop(jid, None)


def main() -> None:
    send({"id": None, "type": "ready"})
    for raw in sys.stdin:
        raw = raw.strip()
        if not raw:
            continue
        try:
            job = json.loads(raw)
        except json.JSONDecodeError:
            send({"id": None, "type": "error", "message": "geçersiz JSON"})
            continue
        if job.get("cmd") == "ping":
            send({"id": job.get("id"), "type": "result", "result": "pong"})
        elif job.get("cmd") == "cancel":
            ev = _jobs.get(job.get("target", ""))
            if ev:
                ev.set()
        else:
            _jobs[job["id"]] = threading.Event()
            threading.Thread(target=handle, args=(job,), daemon=True).start()


if __name__ == "__main__":
    main()
