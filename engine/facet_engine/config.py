"""Arayüzdeki ayarların motor tarafındaki karşılığı (app/src/renderer/src/data/types.ts ile aynı alanlar)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Purpose = Literal["archive", "count", "video"]
Detector = Literal["yunet", "retinaface", "mtcnn"]
Recognizer = Literal["arcface", "facenet", "auraface"]
Reducer = Literal["none", "pca", "umap"]


@dataclass(frozen=True)
class PipelineSettings:
    detector: Detector = "yunet"
    recognizer: Recognizer = "arcface"
    reducer: Reducer = "pca"
    min_cluster_size: int = 3
    min_samples: int = 2
    quality_threshold: float = 0.45
    light_correction: bool = True
    frames_per_second: int = 2
    #: PCA/UMAP hedef boyutu.
    reduced_dim: int = 32


PRESETS: dict[Purpose, PipelineSettings] = {
    "archive": PipelineSettings(detector="retinaface", recognizer="arcface", reducer="umap",
                                min_cluster_size=3, min_samples=2, quality_threshold=0.45),
    "count": PipelineSettings(detector="yunet", recognizer="arcface", reducer="pca",
                              min_cluster_size=2, min_samples=1, quality_threshold=0.35),
    "video": PipelineSettings(detector="yunet", recognizer="facenet", reducer="umap",
                              min_cluster_size=8, min_samples=4, quality_threshold=0.55,
                              frames_per_second=3),
}
