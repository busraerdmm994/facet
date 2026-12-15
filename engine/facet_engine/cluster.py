"""HDBSCAN ile kişilere ayırma. -1 etiketi 'hiçbir kişiye eşleşmeyen yüz' demektir."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.cluster import HDBSCAN


@dataclass(frozen=True)
class ClusterResult:
    labels: np.ndarray
    #: Her yüzün kendi kümesine ait olma gücü (0-1).
    probabilities: np.ndarray

    @property
    def person_count(self) -> int:
        return int(len(set(self.labels.tolist()) - {-1}))

    @property
    def unmatched_count(self) -> int:
        return int((self.labels == -1).sum())


def cluster(X: np.ndarray, min_cluster_size: int, min_samples: int) -> ClusterResult:
    model = HDBSCAN(min_cluster_size=max(2, min_cluster_size), min_samples=max(1, min_samples), copy=True)
    labels = model.fit_predict(X)
    return ClusterResult(labels=labels, probabilities=model.probabilities_)
