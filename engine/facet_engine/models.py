"""Yüz tespit ve tanıma modelleri.

Dedektörler: YuNet (derin, 5 landmark) ve Haar kaskadı (klasik Viola-Jones).
Tanıma: ArcFace mimarili AuraFace (512 boyut), SFace (128 boyut) ve klasik
Eigenfaces (hizalı piksellere PCA). Her biri `get_detector` / `get_embedder`
ile adıyla seçilir; arayüzdeki seçenekler bu adlarla eşleşir.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Protocol

import cv2
import numpy as np

from .reduce import PCA

MODELS_DIR = Path(os.environ.get("FACET_MODELS", Path(__file__).resolve().parent.parent / "models"))


@dataclass(frozen=True)
class Detection:
    #: x, y, genişlik, yükseklik (piksel)
    box: tuple[float, float, float, float]
    #: Nx2 landmark. 5 nokta: görüntüde soldaki göz, sağdaki göz, burun, ağzın sol ve sağ köşesi.
    #: Haar dedektörü yalnızca iki göz verebilir (2 nokta).
    landmarks: np.ndarray
    confidence: float


class FaceDetector(Protocol):
    name: str

    def detect(self, image_bgr: np.ndarray) -> list[Detection]: ...


class FaceEmbedder(Protocol):
    name: str
    dim: int

    def embed(self, aligned_faces: list[np.ndarray]) -> np.ndarray:
        """112x112 BGR hizalı yüzlerden (N, dim) vektör üretir."""
        ...


def _require(path: Path) -> str:
    if not path.exists():
        raise FileNotFoundError(f"Model dosyası bulunamadı: {path}. engine/models/README.md'ye bakın.")
    return str(path)


# ---------------------------------------------------------------- dedektörler


class YuNetDetector:
    name = "yunet"

    def __init__(self, score_threshold: float = 0.8):
        self._net = cv2.FaceDetectorYN.create(
            _require(MODELS_DIR / "face_detection_yunet_2023mar.onnx"), "", (320, 320), score_threshold, 0.3, 5000
        )

    def detect(self, image_bgr: np.ndarray) -> list[Detection]:
        h, w = image_bgr.shape[:2]
        self._net.setInputSize((w, h))
        _, faces = self._net.detect(image_bgr)
        if faces is None:
            return []
        out = []
        for f in faces:
            out.append(Detection(box=tuple(map(float, f[:4])), landmarks=f[4:14].reshape(5, 2).astype(np.float64), confidence=float(f[14])))
        return out


class HaarDetector:
    """Viola-Jones: Haar öznitelikleri + AdaBoost kaskadı. Gözler ayrı bir kaskadla aranır."""

    name = "haar"

    def __init__(self):
        base = Path(cv2.data.haarcascades)
        self._face = cv2.CascadeClassifier(str(base / "haarcascade_frontalface_default.xml"))
        self._eye = cv2.CascadeClassifier(str(base / "haarcascade_eye.xml"))

    def detect(self, image_bgr: np.ndarray) -> list[Detection]:
        gray = cv2.equalizeHist(cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY))
        min_side = max(24, min(gray.shape) // 40)
        boxes = self._face.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=6, minSize=(min_side, min_side))
        out = []
        for x, y, w, h in boxes:
            out.append(Detection(box=(float(x), float(y), float(w), float(h)), landmarks=self._eyes(gray, x, y, w, h), confidence=1.0))
        return out

    def _eyes(self, gray: np.ndarray, x: int, y: int, w: int, h: int) -> np.ndarray:
        upper = gray[y : y + h // 2, x : x + w]
        eyes = self._eye.detectMultiScale(upper, scaleFactor=1.1, minNeighbors=5, minSize=(w // 10, w // 10))
        centers = sorted(((ex + ew / 2, ey + eh / 2) for ex, ey, ew, eh in eyes), key=lambda c: c[0])
        if len(centers) >= 2:
            left, right = centers[0], centers[-1]
            if right[0] - left[0] > w * 0.25:
                return np.array([[x + left[0], y + left[1]], [x + right[0], y + right[1]]], dtype=np.float64)
        # Gözler bulunamazsa yüz kutusunun tipik oranlarından tahmin edilir.
        return np.array([[x + 0.32 * w, y + 0.40 * h], [x + 0.68 * w, y + 0.40 * h]], dtype=np.float64)


# ---------------------------------------------------------------- tanıma


class AuraFaceEmbedder:
    """ArcFace (ResNet-100) mimarili AuraFace v1, ONNX Runtime ile."""

    name = "arcface"
    dim = 512

    def __init__(self):
        import onnxruntime as ort

        opts = ort.SessionOptions()
        opts.log_severity_level = 3
        self._sess = ort.InferenceSession(_require(MODELS_DIR / "auraface_glintr100.onnx"), opts, providers=["CPUExecutionProvider"])
        self._input = self._sess.get_inputs()[0].name

    def embed(self, aligned_faces: list[np.ndarray]) -> np.ndarray:
        if not aligned_faces:
            return np.zeros((0, self.dim), np.float32)
        out = []
        for i in range(0, len(aligned_faces), 32):
            batch = np.stack([cv2.cvtColor(f, cv2.COLOR_BGR2RGB) for f in aligned_faces[i : i + 32]]).astype(np.float32)
            batch = ((batch - 127.5) / 127.5).transpose(0, 3, 1, 2)
            out.append(self._sess.run(None, {self._input: batch})[0])
        return np.vstack(out)


class SFaceEmbedder:
    name = "sface"
    dim = 128

    def __init__(self):
        self._net = cv2.FaceRecognizerSF.create(_require(MODELS_DIR / "face_recognition_sface_2021dec.onnx"), "")

    def embed(self, aligned_faces: list[np.ndarray]) -> np.ndarray:
        if not aligned_faces:
            return np.zeros((0, self.dim), np.float32)
        return np.vstack([self._net.feature(f) for f in aligned_faces])


class EigenfaceEmbedder:
    """Turk ve Pentland (1991): hizalı, histogramı eşitlenmiş gri yüzlerin PCA izdüşümü.

    Önceden eğitilmiş bir ağ yoktur; temel bileşenler oturumdaki yüzlerin kendisinden çıkarılır.
    """

    name = "eigenfaces"
    dim = 64
    side = 48

    def embed(self, aligned_faces: list[np.ndarray]) -> np.ndarray:
        if not aligned_faces:
            return np.zeros((0, self.dim), np.float32)
        rows = []
        for f in aligned_faces:
            g = cv2.equalizeHist(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY))
            # Saç ve arka planın etkisini azaltmak için yüzün iç bölgesi alınır.
            g = cv2.resize(g[16:104, 14:98], (self.side, self.side), interpolation=cv2.INTER_AREA)
            v = g.astype(np.float64).ravel()
            rows.append((v - v.mean()) / (v.std() + 1e-6))
        X = np.vstack(rows)
        k = min(self.dim, len(X) - 1) if len(X) > 1 else 1
        Z = PCA(k).fit_transform(X)
        # İlk bileşenler çoğunlukla aydınlatmayı taşır; atılarak kimliğe odaklanılır.
        drop = 3 if Z.shape[1] > 10 else 0
        return Z[:, drop:].astype(np.float32)


DETECTORS = {"yunet": YuNetDetector, "haar": HaarDetector}
EMBEDDERS = {"arcface": AuraFaceEmbedder, "sface": SFaceEmbedder, "eigenfaces": EigenfaceEmbedder}


@lru_cache(maxsize=None)
def get_detector(name: str) -> FaceDetector:
    if name not in DETECTORS:
        raise ValueError(f"bilinmeyen dedektör: {name}")
    return DETECTORS[name]()


@lru_cache(maxsize=None)
def get_embedder(name: str) -> FaceEmbedder:
    if name not in EMBEDDERS:
        raise ValueError(f"bilinmeyen tanıma modeli: {name}")
    return EMBEDDERS[name]()
