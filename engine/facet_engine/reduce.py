"""Boyut indirgeme. PCA, kütüphaneye bırakılmadan SVD ile elle uygulanır."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass
class PCA:
    n_components: int
    mean_: np.ndarray | None = None
    components_: np.ndarray | None = None
    explained_variance_ratio_: np.ndarray | None = None

    def fit(self, X: np.ndarray) -> "PCA":
        X = np.asarray(X, dtype=np.float64)
        self.mean_ = X.mean(axis=0)
        Xc = X - self.mean_
        # Xc = U S V^T; temel bileşenler V'nin satırları, varyanslar S^2 / (n-1).
        _, S, Vt = np.linalg.svd(Xc, full_matrices=False)
        k = min(self.n_components, Vt.shape[0])
        # İşaret belirsizliğini sabitle: her bileşende mutlak değeri en büyük eleman pozitif olsun.
        signs = np.sign(Vt[np.arange(Vt.shape[0]), np.abs(Vt).argmax(axis=1)])
        Vt = Vt * signs[:, None]
        self.components_ = Vt[:k]
        var = S**2 / max(1, X.shape[0] - 1)
        self.explained_variance_ratio_ = var[:k] / var.sum()
        return self

    def transform(self, X: np.ndarray) -> np.ndarray:
        assert self.components_ is not None, "önce fit çağrılmalı"
        return (np.asarray(X, dtype=np.float64) - self.mean_) @ self.components_.T

    def fit_transform(self, X: np.ndarray) -> np.ndarray:
        return self.fit(X).transform(X)


def l2_normalize(X: np.ndarray, eps: float = 1e-12) -> np.ndarray:
    """Yüz vektörlerini birim uzunluğa getirir; böylece Öklid mesafesi kosinüs mesafesiyle aynı sırayı verir."""
    return X / np.maximum(np.linalg.norm(X, axis=1, keepdims=True), eps)


def reduce(X: np.ndarray, method: str, dim: int, seed: int = 0) -> np.ndarray:
    X = l2_normalize(np.asarray(X, dtype=np.float64))
    if method == "none" or dim >= X.shape[1]:
        return X
    if method == "pca":
        return PCA(dim).fit_transform(X)
    if method == "umap":
        try:
            import umap  # type: ignore[import-not-found]
        except ImportError as exc:  # pragma: no cover - isteğe bağlı bağımlılık
            raise RuntimeError("UMAP için 'umap-learn' paketini kurun") from exc
        return umap.UMAP(n_components=dim, metric="cosine", random_state=seed).fit_transform(X)
    raise ValueError(f"bilinmeyen boyut indirgeme yöntemi: {method}")
