"""HDBSCAN'den sonra çalışan eşik adımı: "aynı kişi / sor / yeni kişi" kuralı.

HDBSCAN kişi kararını yoğunluğa göre verir ve sabit bir benzerlik eşiği kullanmaz. Bu iki
duruma yol açar:
  * Az yüzlü bir kişi (örneğin 6 fotoğraf) hiç küme oluşturmaz; bütün yüzler "eşleşmeyen" kalır.
  * Aynı kişi iki gruba bölünebilir ya da bir gruba ona benzemeyen yüzler girebilir.

Bu adım sonucu, LFW'de ölçülen kosinüs benzerliği sınırlarıyla (review.REVIEW_ZONES) düzeltir:
  benzerlik >= üst sınır  -> kesin aynı kişi: otomatik birleştirilir / eklenir
  benzerlik <  alt sınır  -> kesin farklı kişi: gruptan çıkarılır, yeni kişi ya da eşleşmeyen olur
  arada                   -> kararsız: karar verilmez, review.build_questions kullanıcıya sorar

"Benzerlik" her yerde ortalama bağlantıdır (average linkage): bir yüz ile bir grup arasında,
yüzün gruptaki yüzlere ortalama kosinüs benzerliği; iki grup arasında, yüz çiftlerinin ortalaması.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from sklearn.cluster import AgglomerativeClustering

from .review import REVIEW_ZONES


@dataclass
class ThresholdStats:
    #: Kendi grubuna alt sınırın altında benzeyen, gruptan çıkarılan yüzler.
    ejected: int = 0
    #: Üst sınırın üstünde benzediği için birleştirilen grup çiftleri.
    merged: int = 0
    #: Eşleşmeyenken bir gruba üst sınırın üstünde benzediği için eklenen yüzler.
    attached: int = 0
    #: Eşleşmeyen yüzlerden açılan yeni kişiler ve bu kişilerdeki yüz sayısı.
    created: int = 0
    created_faces: int = 0
    zone: tuple[float, float] | None = None

    def as_dict(self) -> dict:
        return {
            "ejected": self.ejected,
            "merged": self.merged,
            "attached": self.attached,
            "created": self.created,
            "createdFaces": self.created_faces,
            "zone": list(self.zone) if self.zone else None,
        }


def average_linkage_groups(X: np.ndarray, threshold: float) -> np.ndarray:
    """Ortalama bağlantıyla birleştirme: iki grubun yüzleri arasındaki ortalama kosinüs
    benzerliği eşiği geçtiği sürece gruplar birleşir. Etiket dizisi döner.
    (Kosinüs uzaklığı = 1 - benzerlik olduğu için uzaklık eşiği 1 - threshold.)"""
    if len(X) < 2:
        return np.zeros(len(X), dtype=int)
    model = AgglomerativeClustering(
        n_clusters=None, metric="cosine", linkage="average", distance_threshold=1.0 - threshold
    )
    return model.fit_predict(X)


def apply_thresholds(X: np.ndarray, labels: np.ndarray, min_cluster_size: int, recognizer: str):
    """X: L2 ile normalize edilmiş vektörler. labels: HDBSCAN etiketleri (-1 eşleşmeyen).
    Yeni etiketleri ve neyin değiştiğini döner. Eşik bilinmeyen modelde (Eigenfaces) dokunmaz."""
    zone = REVIEW_ZONES.get(recognizer)
    labels = labels.copy()
    stats = ThresholdStats(zone=zone)
    if zone is None or len(X) < 2:
        return labels, stats
    lo, hi = zone
    min_size = max(2, min_cluster_size)

    def groups():
        return [int(c) for c in np.unique(labels) if c != -1]

    # 1) Kesin farklı: kendi grubuna (kendisi hariç) ortalama benzerliği alt sınırın altında kalan yüz çıkar.
    for c in groups():
        idx = np.flatnonzero(labels == c)
        if len(idx) < 3:
            continue
        total = X[idx].sum(axis=0)
        own = (X[idx] @ total - 1.0) / (len(idx) - 1)
        out = idx[own < lo]
        labels[out] = -1
        stats.ejected += len(out)
        if (labels == c).sum() < min_size:  # grup dağıldı: kalanlar da eşleşmeyene döner
            rest = np.flatnonzero(labels == c)
            labels[rest] = -1
            stats.ejected += len(rest)

    # 2) Kesin aynı: ortalama benzerliği üst sınırı geçen gruplar birleşir.
    while True:
        cs = groups()
        if len(cs) < 2:
            break
        M = np.vstack([X[labels == c].mean(axis=0) for c in cs])
        G = M @ M.T
        np.fill_diagonal(G, -np.inf)
        i, j = np.unravel_index(int(G.argmax()), G.shape)
        if G[i, j] < hi:
            break
        labels[labels == cs[j]] = cs[i]
        stats.merged += 1

    # 3) Kesin aynı: eşleşmeyen yüz bir gruba üst sınırın üstünde benziyorsa eklenir.
    cs = groups()
    noise = np.flatnonzero(labels == -1)
    if cs and len(noise):
        M = np.vstack([X[labels == c].mean(axis=0) for c in cs])
        S = X[noise] @ M.T
        best = S.argmax(axis=1)
        ok = S[np.arange(len(noise)), best] >= hi
        for face, b in zip(noise[ok], best[ok]):
            labels[face] = cs[b]
        stats.attached += int(ok.sum())

    # 4) Yeni kişi: kalan eşleşmeyen yüzler kendi aralarında üst sınırın üstünde benzeşiyorsa,
    #    en az "bir kişi için en az yüz" kadar yüzle yeni bir kişi olur.
    noise = np.flatnonzero(labels == -1)
    if len(noise) >= min_size:
        sub = average_linkage_groups(X[noise], hi)
        next_label = (max(groups()) + 1) if groups() else 0
        for g in np.unique(sub):
            members = noise[sub == g]
            if len(members) >= min_size:
                labels[members] = next_label
                next_label += 1
                stats.created += 1
                stats.created_faces += len(members)

    return labels, stats
