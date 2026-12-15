"""Kalite filtresi: hizalanmış yüz kırpmaları için 0-1 arası puan.

Puan üç ölçümün ağırlıklı birleşimidir:
- keskinlik: Laplacian operatörünün varyansı (bulanık görüntüde düşük)
- pozlama: ortalama parlaklığın orta griden uzaklığı
- boyut: orijinal görüntüdeki yüz kutusunun kısa kenarı
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np


@dataclass(frozen=True)
class QualityReport:
    sharpness: float
    exposure: float
    size: float
    score: float


def laplacian_variance(gray: np.ndarray) -> float:
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def _saturate(x: float, lo: float, hi: float) -> float:
    return float(np.clip((x - lo) / (hi - lo), 0.0, 1.0))


def assess(face_bgr: np.ndarray, box_short_side: float, weights: tuple[float, float, float] = (0.5, 0.25, 0.25)) -> QualityReport:
    gray = cv2.cvtColor(face_bgr, cv2.COLOR_BGR2GRAY) if face_bgr.ndim == 3 else face_bgr
    sharp = _saturate(laplacian_variance(gray), 20.0, 300.0)
    mean = float(gray.mean())
    exposure = 1.0 - min(1.0, abs(mean - 128.0) / 110.0)
    size = _saturate(box_short_side, 24.0, 96.0)
    w = np.asarray(weights) / np.sum(weights)
    score = float(w @ np.array([sharp, exposure, size]))
    return QualityReport(sharp, exposure, size, score)
