"""Laboratuvar: etiketli bir veri setinde model kombinasyonlarını zor koşullar altında karşılaştırır.

Veri seti yapısı: kök klasörün her alt klasörü bir kişidir, içindeki fotoğraflar o kişiye aittir.
Her fotoğraftaki en büyük yüz değerlendirmeye alınır.

Koşullar:
- normal: görüntü olduğu gibi
- lowlight: gamma ile karartma ve gürültü (tespitten önce uygulanır)
- lowres: görüntü yüz başına yaklaşık 24 piksele düşürülüp büyütülür
- pose: yalnızca belirgin yan dönük yüzlerin fotoğrafları (YuNet landmark'larından yaw tahmini en
  yüksek %35). Alt küme her dedektör için aynıdır; böylece dedektörler aynı fotoğraflarda karşılaştırılır.
"""

from __future__ import annotations

import random
import time
from pathlib import Path
from threading import Event

import cv2
import numpy as np

from .align import align_face
from .cluster import cluster
from .degrade import low_light
from .metrics import evaluate as score
from .models import get_detector, get_embedder
from .pipeline import Cancelled, Emit, list_images, read_image
from .preprocess import clahe_luminance, resize_max_side
from .reduce import reduce

CONDITIONS = ["normal", "lowlight", "pose", "lowres"]


def yaw_score(landmarks: np.ndarray) -> float:
    """Burnun iki göz ortasından yatay sapması, göz arası mesafeye oranlanır (0: tam karşıdan)."""
    if len(landmarks) < 3:
        return 0.0
    le, re, nose = landmarks[0], landmarks[1], landmarks[2]
    eye_dist = np.linalg.norm(re - le) + 1e-6
    return float(abs(nose[0] - (le[0] + re[0]) / 2) / eye_dist)


def _degrade(image: np.ndarray, condition: str, box_side: float | None) -> np.ndarray:
    if condition == "lowlight":
        return low_light(image, gamma=3.0, noise_sigma=10.0)
    if condition == "lowres":
        # Yüzün kısa kenarı ~24 piksele inecek şekilde tüm görüntü küçültülüp büyütülür.
        side = box_side or min(image.shape[:2]) / 2
        f = min(1.0, 24.0 / max(side, 1.0))
        h, w = image.shape[:2]
        small = cv2.resize(image, (max(8, round(w * f)), max(8, round(h * f))), interpolation=cv2.INTER_AREA)
        return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)
    return image


def load_dataset(root: str, max_people: int, per_person: int, seed: int = 0) -> list[tuple[str, Path]]:
    rng = random.Random(seed)
    people = sorted(p for p in Path(root).iterdir() if p.is_dir())
    items = []
    for person in people:
        imgs = list_images(person)
        if len(imgs) >= 2:
            rng.shuffle(imgs)
            items.append((person.name, imgs[:per_person]))
    items.sort(key=lambda x: -len(x[1]))
    items = items[:max_people]
    return [(name, img) for name, imgs in items for img in imgs]


def run_lab(
    root: str,
    detectors: list[str],
    embedders: list[str],
    reducers: list[str],
    emit: Emit,
    cancel: Event,
    max_people: int = 40,
    per_person: int = 12,
    min_cluster_size: int = 3,
    min_samples: int = 2,
) -> dict:
    dataset = load_dataset(root, max_people, per_person)
    if len(dataset) < 6:
        raise ValueError("Veri setinde yeterli fotoğraf yok. Her alt klasör bir kişi olmalı ve en az 2 fotoğraf içermeli.")
    images = []
    for name, path in dataset:
        img = read_image(path)
        if img is not None:
            images.append((name, resize_max_side(img, 800)[0]))

    # Poz alt kümesi: YuNet landmark'larıyla bir kez, dedektörden bağımsız belirlenir.
    yunet = get_detector("yunet")
    # İlerleme birimi: poz taraması 1, her dedektör x koşul taraması 1, her tanıma adımı 1
    steps = 1 + len(detectors) * 3 * (1 + len(embedders))
    step = 0.0

    def tick(label: dict, frac: float = 0.0) -> None:
        emit({"type": "progress", **label, "done": round(step + frac, 3), "total": steps})

    yaws = {}
    for k, (_, img) in enumerate(images):
        if k % 20 == 0:
            tick({"stage": "pose"}, k / len(images))
        dets = yunet.detect(img)
        if dets:
            yaws[k] = yaw_score(max(dets, key=lambda d: d.box[2] * d.box[3]).landmarks)
    pose_images = set()
    if len(yaws) >= 10:
        cut = float(np.quantile(list(yaws.values()), 0.65))
        pose_images = {k for k, y in yaws.items() if y >= cut}

    step += 1
    rows: dict[tuple[str, str, str], dict] = {}

    for det_name in detectors:
        detector = get_detector(det_name)
        # Koşul başına: hizalı yüzler, kişi etiketleri, yaw puanları
        per_condition: dict[str, tuple[list[np.ndarray], list[str], list[int], int]] = {}
        clean_box: dict[int, float] = {}
        for condition in ["normal", "lowlight", "lowres"]:
            crops, labels, owners, found = [], [], [], 0
            t0 = time.perf_counter()
            for k, (name, img) in enumerate(images):
                if cancel.is_set():
                    raise Cancelled()
                if k % 20 == 0:
                    tick({"stage": "detect", "detector": det_name, "condition": condition}, k / len(images))
                src = _degrade(img, condition, clean_box.get(k))
                src = clahe_luminance(src)
                dets = detector.detect(src)
                if not dets:
                    continue
                d = max(dets, key=lambda d: d.box[2] * d.box[3])
                if condition == "normal":
                    clean_box[k] = min(d.box[2], d.box[3])
                found += 1
                crops.append(align_face(src, d.landmarks))
                labels.append(name)
                owners.append(k)
            per_condition[condition] = (crops, labels, owners, found)
            step += 1
            tick({"stage": "detect", "detector": det_name, "condition": condition})

        # Poz: normal koşulda, yan dönük fotoğraflardan gelen yüzler
        crops, labels, owners, _ = per_condition["normal"]
        pose_keep = [i for i, k in enumerate(owners) if k in pose_images]
        if pose_keep:
            per_condition["pose"] = ([crops[i] for i in pose_keep], [labels[i] for i in pose_keep],
                                     [owners[i] for i in pose_keep], len(pose_keep))

        for emb_name in embedders:
            embedder = get_embedder(emb_name)
            vectors: dict[str, np.ndarray] = {}
            speed = None
            for condition in ["normal", "lowlight", "lowres"]:
                if cancel.is_set():
                    raise Cancelled()
                crops = per_condition[condition][0]
                t0 = time.perf_counter()
                vectors[condition] = embedder.embed(crops) if crops else np.zeros((0, 1))
                if condition == "normal" and crops:
                    speed = (time.perf_counter() - t0) / len(crops) * 100
                step += 1
                tick({"stage": "embed", "detector": det_name, "embedder": emb_name, "condition": condition})
            if "pose" in per_condition:
                vectors["pose"] = vectors["normal"][pose_keep]

            for red in reducers:
                key = (det_name, emb_name, red)
                row = {"detector": det_name, "recognizer": emb_name, "reducer": red,
                       "secondsPer100": round(speed or 0.0, 1), "scores": {}, "found": {}}
                for condition in CONDITIONS:
                    if condition not in vectors or len(vectors[condition]) < 6:
                        continue
                    labels = np.array(per_condition[condition][1])
                    _, true = np.unique(labels, return_inverse=True)
                    Z = reduce(vectors[condition], red, 32)
                    pred = cluster(Z, min_cluster_size, min_samples).labels
                    s = score(true, pred)
                    row["scores"][condition] = [round(s.purity, 4), round(s.ari, 4), round(s.nmi, 4)]
                    row["found"][condition] = int(len(labels))
                rows[key] = row

    return {
        "dataset": {"root": root, "people": len({n for n, _ in images}), "images": len(images)},
        "conditions": CONDITIONS,
        "rows": list(rows.values()),
    }
