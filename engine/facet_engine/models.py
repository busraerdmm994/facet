"""Yüz tespit ve tanıma modelleri için ortak sözleşme.

Model dosyaları (ONNX) henüz bağlanmadı. Her model bu sınıflardan birini
uygulayarak pipeline'a takılır; arayüzdeki seçimler bu kayıt defterinden okunur.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

import numpy as np


@dataclass(frozen=True)
class Detection:
    #: x, y, genişlik, yükseklik (piksel)
    box: tuple[float, float, float, float]
    #: 5x2 landmark: sol göz, sağ göz, burun, ağzın sol ve sağ köşesi
    landmarks: np.ndarray
    confidence: float


class FaceDetector(Protocol):
    name: str

    def detect(self, image_bgr: np.ndarray) -> list[Detection]: ...


class FaceEmbedder(Protocol):
    name: str
    dim: int

    def embed(self, aligned_faces: np.ndarray) -> np.ndarray:
        """(N, 112, 112, 3) hizalı yüzlerden (N, dim) vektör üretir."""
        ...


DETECTORS: dict[str, type] = {}
EMBEDDERS: dict[str, type] = {}
