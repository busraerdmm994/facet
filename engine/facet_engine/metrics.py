"""Gruplama başarısı: saflık (purity), ARI ve NMI.

Saflık ve karışıklık tablosu elle hesaplanır; ARI ve NMI aynı tablodan
formülleriyle çıkarılır, sklearn yalnızca testlerde doğrulama için kullanılır.
"""

from __future__ import annotations

from dataclasses import dataclass
from math import comb

import numpy as np


def contingency(true: np.ndarray, pred: np.ndarray) -> np.ndarray:
    """n_ij: gerçek kişi i'nin kaç yüzü tahmin edilen grup j'ye düştü."""
    _, t = np.unique(true, return_inverse=True)
    _, p = np.unique(pred, return_inverse=True)
    table = np.zeros((t.max() + 1, p.max() + 1), dtype=np.int64)
    np.add.at(table, (t, p), 1)
    return table


def purity(true: np.ndarray, pred: np.ndarray) -> float:
    """Her grubu içindeki en kalabalık gerçek kişiyle eşle; doğru eşlenen yüzlerin oranı."""
    table = contingency(true, pred)
    return float(table.max(axis=0).sum() / table.sum())


def adjusted_rand_index(true: np.ndarray, pred: np.ndarray) -> float:
    table = contingency(true, pred)
    n = int(table.sum())
    sum_ij = sum(comb(int(x), 2) for x in table.ravel())
    sum_a = sum(comb(int(x), 2) for x in table.sum(axis=1))
    sum_b = sum(comb(int(x), 2) for x in table.sum(axis=0))
    expected = sum_a * sum_b / comb(n, 2)
    max_index = (sum_a + sum_b) / 2
    if max_index == expected:
        return 1.0
    return float((sum_ij - expected) / (max_index - expected))


def normalized_mutual_info(true: np.ndarray, pred: np.ndarray) -> float:
    """Aritmetik ortalama ile normalize edilmiş ortak bilgi (sklearn varsayılanı)."""
    table = contingency(true, pred).astype(np.float64)
    n = table.sum()
    pij = table / n
    pi, pj = pij.sum(axis=1), pij.sum(axis=0)
    nz = pij > 0
    mi = float((pij[nz] * np.log(pij[nz] / np.outer(pi, pj)[nz])).sum())
    h_true = float(-(pi[pi > 0] * np.log(pi[pi > 0])).sum())
    h_pred = float(-(pj[pj > 0] * np.log(pj[pj > 0])).sum())
    denom = (h_true + h_pred) / 2
    return 1.0 if denom == 0 else mi / denom


@dataclass(frozen=True)
class Scores:
    purity: float
    ari: float
    nmi: float


def evaluate(true: np.ndarray, pred: np.ndarray, noise_as_singletons: bool = True) -> Scores:
    """Eşleşmeyen yüzler (-1) varsayılan olarak her biri ayrı bir grup sayılır.

    Böylece gürültü tek bir dev "küme" gibi davranıp metrikleri bozmaz. Dikkat: tek elemanlı
    gruplar saflığı yükseltir (her şey gürültü olursa saflık 1 olur); bu stratejiyi ARI cezalandırır
    (0 verir). Saflık bu yüzden ARI ve NMI ile birlikte okunmalıdır."""
    pred = np.asarray(pred).copy()
    if noise_as_singletons:
        noise = pred == -1
        pred[noise] = pred.max(initial=0) + 1 + np.arange(noise.sum())
    return Scores(purity(true, pred), adjusted_rand_index(true, pred), normalized_mutual_info(true, pred))
