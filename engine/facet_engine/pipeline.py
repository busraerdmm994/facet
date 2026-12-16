"""Uçtan uca gruplama: kaynak -> yüzler -> vektörler -> kişiler.

Görüntü başına ön işleme, tespit, hizalama ve kalite filtresi tek geçişte yapılır
(görüntüler bellekte tutulmaz); ardından tüm yüzler toplu olarak vektörlenir,
boyutu indirgenir ve HDBSCAN ile kümelenir.
"""

from __future__ import annotations

import base64
import time
from dataclasses import dataclass, field
from pathlib import Path
from threading import Event
from typing import Callable, Iterator

import cv2
import numpy as np

from .align import align_face
from .cluster import cluster
from .review import build_questions
from .threshold import apply_thresholds
from .config import PipelineSettings
from .models import Detection, get_detector, get_embedder
from .preprocess import clahe_luminance, resize_max_side
from .quality import assess
from .reduce import PCA, l2_normalize, reduce

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tif", ".tiff"}
VIDEO_EXTS = {".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v"}

Emit = Callable[[dict], None]


class Cancelled(Exception):
    pass


@dataclass
class Face:
    source: str
    #: Video için saniye, fotoğraf için None.
    time: float | None
    box: tuple[float, float, float, float]
    quality: float
    crop: np.ndarray = field(repr=False)


def read_image(path: str | Path) -> np.ndarray | None:
    """Türkçe karakterli Windows yollarında cv2.imread çalışmadığı için bayttan çözülür."""
    try:
        data = np.fromfile(str(path), dtype=np.uint8)
    except OSError:
        return None
    return cv2.imdecode(data, cv2.IMREAD_COLOR) if data.size else None


def list_images(folder: str | Path) -> list[Path]:
    return sorted(p for p in Path(folder).rglob("*") if p.suffix.lower() in IMAGE_EXTS and p.is_file())


def iter_frames(path: str, fps: float) -> Iterator[tuple[float, np.ndarray, int, int]]:
    """(saniye, kare, işlenen sıra, toplam) üretir; saniyede `fps` kare örneklenir."""
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise ValueError(f"Video açılamadı: {path}")
    native = cap.get(cv2.CAP_PROP_FPS) or 25.0
    count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    step = max(1, round(native / fps))
    total = max(1, count // step)
    idx = n = 0
    try:
        while True:
            ok = cap.grab()
            if not ok:
                break
            if idx % step == 0:
                ok, frame = cap.retrieve()
                if ok:
                    yield idx / native, frame, n, total
                    n += 1
            idx += 1
    finally:
        cap.release()


def video_duration(path: str) -> float:
    cap = cv2.VideoCapture(path)
    try:
        native = cap.get(cv2.CAP_PROP_FPS) or 25.0
        return float((cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0) / native)
    finally:
        cap.release()


def extract_faces(
    image: np.ndarray,
    settings: PipelineSettings,
    source: str,
    t: float | None = None,
) -> tuple[list[Face], int]:
    """Bir görüntüden kalite filtresini geçen yüzleri ve elenen yüz sayısını döner."""
    image, scale = resize_max_side(image)
    if settings.light_correction:
        image = clahe_luminance(image)
    detections: list[Detection] = get_detector(settings.detector).detect(image)
    kept, dropped = [], 0
    for d in detections:
        crop = align_face(image, d.landmarks)
        short = min(d.box[2], d.box[3]) / scale
        q = assess(crop, short).score
        if q < settings.quality_threshold:
            dropped += 1
            continue
        box = tuple(v / scale for v in d.box)
        kept.append(Face(source=source, time=t, box=box, quality=q, crop=crop))  # type: ignore[arg-type]
    return kept, dropped


def thumb(crop: np.ndarray, side: int = 96) -> str:
    small = cv2.resize(crop, (side, side), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 82])
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def merge_intervals(times: list[float], gap: float, pad: float) -> list[list[float]]:
    out: list[list[float]] = []
    for t in sorted(times):
        if out and t - out[-1][1] <= gap:
            out[-1][1] = t + pad
        else:
            out.append([max(0.0, t - pad), t + pad])
    return out


def run(
    source: str,
    kind: str,
    settings: PipelineSettings,
    emit: Emit,
    cancel: Event,
    thumbs_per_person: int = 12,
) -> dict:
    started = time.perf_counter()
    faces: list[Face] = []
    dropped = 0
    units = 0
    duration = None

    def check():
        if cancel.is_set():
            raise Cancelled()

    # 1-4) ön işleme, tespit, hizalama, kalite filtresi
    if kind == "video":
        duration = video_duration(source)
        for t, frame, n, total in iter_frames(source, settings.frames_per_second):
            check()
            kept, d = extract_faces(frame, settings, source, t)
            faces.extend(kept)
            dropped += d
            units = n + 1
            if n % 5 == 0:
                emit({"type": "progress", "stage": "scan", "done": units, "total": total, "faces": len(faces), "dropped": dropped})
        total = units
    else:
        paths = list_images(source)
        total = len(paths)
        if total == 0:
            raise ValueError("Klasörde desteklenen bir fotoğraf bulunamadı (JPG, PNG, BMP, WEBP, TIFF).")
        for n, p in enumerate(paths):
            check()
            img = read_image(p)
            if img is not None:
                kept, d = extract_faces(img, settings, str(p))
                faces.extend(kept)
                dropped += d
            units = n + 1
            emit({"type": "progress", "stage": "scan", "done": units, "total": total, "faces": len(faces), "dropped": dropped})

    emit({"type": "progress", "stage": "scan", "done": total, "total": total, "faces": len(faces), "dropped": dropped})
    if len(faces) < 2:
        raise ValueError("Gruplanacak kadar yüz bulunamadı. Kalite eşiğini düşürmeyi ya da başka bir dedektörü deneyin.")

    # 5) öznitelik çıkarımı
    embedder = get_embedder(settings.recognizer)
    vectors = []
    batch = 32
    for i in range(0, len(faces), batch):
        check()
        if embedder.name == "eigenfaces":
            vectors = [embedder.embed([f.crop for f in faces])]
            break
        vectors.append(embedder.embed([f.crop for f in faces[i : i + batch]]))
        emit({"type": "progress", "stage": "embed", "done": min(len(faces), i + batch), "total": len(faces)})
    X = np.vstack(vectors).astype(np.float64)
    emit({"type": "progress", "stage": "embed", "done": len(faces), "total": len(faces)})

    # 6) boyut indirgeme ve kümeleme
    check()
    emit({"type": "progress", "stage": "cluster", "done": 0, "total": 1})
    Z = reduce(X, settings.reducer, settings.reduced_dim)
    result = cluster(Z, settings.min_cluster_size, settings.min_samples)
    labels = result.labels
    probabilities = result.probabilities.copy()
    threshold_stats = None
    if settings.threshold_step:
        hdb_labels = labels
        labels, stats = apply_thresholds(l2_normalize(X), labels, settings.min_cluster_size, settings.recognizer)
        threshold_stats = stats.as_dict()
        # Eşik adımının yerini değiştirdiği yüzlerin HDBSCAN bağlılık olasılığı anlamını yitirir.
        probabilities[labels != hdb_labels] = 0.5

    # Harita için 2 boyuta indirgeme (her zaman PCA: deterministik ve hızlı).
    XY = PCA(2).fit_transform(l2_normalize(X))
    lo, hi = XY.min(axis=0), XY.max(axis=0)
    XY = (XY - lo) / np.where(hi - lo > 0, hi - lo, 1)

    # Kişiler en kalabalıktan en aza sıralanır.
    ids = [int(c) for c in np.unique(labels) if c != -1]
    ids.sort(key=lambda c: -(labels == c).sum())
    order = {c: i for i, c in enumerate(ids)}

    people = []
    for c in ids:
        idx = np.flatnonzero(labels == c)
        # Kümeye en güçlü bağlı ve en kaliteli yüzler önce gösterilir.
        rank = sorted(idx, key=lambda i: -(probabilities[i] * 0.6 + faces[i].quality * 0.4))
        person = {
            "id": f"p{order[c] + 1}",
            "faceCount": int(len(idx)),
            "thumbs": [thumb(faces[i].crop) for i in rank[:thumbs_per_person]],
            "sources": sorted({faces[i].source for i in idx}),
            "appearances": [],
        }
        if kind == "video":
            pad = 0.5 / settings.frames_per_second
            person["appearances"] = merge_intervals([faces[i].time or 0.0 for i in idx], gap=2.5, pad=pad)
        people.append(person)

    noise = np.flatnonzero(labels == -1)
    map_points = [
        {"x": round(float(XY[i, 0]), 4), "y": round(float(XY[i, 1]), 4), "p": order[int(labels[i])] if labels[i] != -1 else -1}
        for i in range(len(faces))
    ]
    if len(map_points) > 4000:
        step = len(map_points) / 4000
        map_points = [map_points[int(k * step)] for k in range(4000)]

    # 7) Emin olunamayan durumlar için kullanıcıya sorulacak sorular.
    questions = build_questions(l2_normalize(X), labels, {c: f"p{order[c] + 1}" for c in ids}, settings.recognizer)
    map_index = {i: i for i in range(len(faces))}
    if len(faces) > 4000:
        step = len(faces) / 4000
        map_index = {int(k * step): k for k in range(4000)}
    shown_unmatched = {int(f): k for k, f in enumerate(noise[:24])}
    for q in questions:
        if q["kind"] == "group":
            idx = q.pop("faces")
            q["members"] = [
                {"thumb": thumb(faces[i].crop), "source": faces[i].source, "time": faces[i].time, "mapIndex": map_index.get(i)}
                for i in idx
            ]
            continue
        if "face" not in q:
            continue
        i = q.pop("face")
        f = faces[i]
        same_source = [j for j in np.flatnonzero(labels == labels[i]) if faces[j].source == f.source] if labels[i] != -1 else []
        q.update({
            "thumb": thumb(f.crop),
            "source": f.source,
            "time": f.time,
            "mapIndex": map_index.get(i),
            "soleFaceFromSource": len(same_source) <= 1,
        })
        if q["kind"] == "unmatched":
            q["unmatchedIndex"] = shown_unmatched.get(i)

    emit({"type": "progress", "stage": "cluster", "done": 1, "total": 1})
    return {
        "photoCount": total,
        "faceCount": len(faces),
        "droppedCount": dropped,
        "personCount": len(people),
        "unmatchedCount": int(len(noise)),
        "unmatchedThumbs": [thumb(faces[i].crop) for i in noise[:24]],
        "durationSec": duration,
        "people": people,
        "map": map_points,
        "review": questions,
        "thresholdStep": threshold_stats,
        "elapsedSec": round(time.perf_counter() - started, 2),
    }
