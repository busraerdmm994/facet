"""Kümelemenin emin olamadığı yerler için kullanıcıya sorulacak soruları üretir.

HDBSCAN sabit bir benzerlik eşiği kullanmaz; kişi kararını yoğunluğa göre verir. Bu modül
sonucu, yüz vektörleri arasındaki kosinüs benzerliğiyle ikinci kez denetler ve iki yüzün
aynı kişi olup olmadığının belirsiz olduğu "kararsız bölgeye" düşen durumları soru yapar.

Kararsız bölgeler LFW alt kümesinde (30 kişi, 360 yüz) ölçüldü:
  ArcFace: farklı kişi çiftlerinin en yüksek benzerliği 0,38; aynı kişi çiftlerinin %5'i 0,35'in altında.
  SFace:   farklı kişi çiftlerinin en yüksek benzerliği 0,51; aynı kişi çiftlerinin %5'i 0,46'nın altında.
Alt sınırın altındaki benzerlikler pratikte hep farklı kişi, üst sınırın üstündekiler hep aynı kişi.
Eigenfaces'te iki dağılım neredeyse tamamen örtüştüğü için soru üretilmez.

Yüz vektörleri soru üretmek için yalnızca bellekte kullanılır; diske yazılmaz.
"""

from __future__ import annotations

import numpy as np

#: Model başına (alt, üst) kosinüs benzerliği sınırları.
REVIEW_ZONES: dict[str, tuple[float, float]] = {
    "arcface": (0.25, 0.40),
    "sface": (0.35, 0.50),
}

MAX_PAIRS = 15
MAX_MEMBERS = 20
MAX_UNMATCHED = 20
MAX_GROUPS = 10


def build_questions(X: np.ndarray, labels: np.ndarray, person_ids: dict[int, str], recognizer: str) -> list[dict]:
    """X: L2 ile normalize edilmiş vektörler (N, d). labels: HDBSCAN etiketleri (-1 = eşleşmeyen).
    person_ids: küme etiketi -> kişi kimliği ("p1"...).

    Dönen sorular yüz indeksleriyle gelir ("face"); küçük resim ve kaynak bilgisini çağıran ekler.
    """
    zone = REVIEW_ZONES.get(recognizer)
    if zone is None:
        return []
    lo, hi = zone

    clusters = sorted(person_ids)
    members = {c: np.flatnonzero(labels == c) for c in clusters}
    # Bir grubun ortalama vektörüyle iç çarpım = gruptaki yüzlere ortalama kosinüs benzerliği.
    means = np.vstack([X[members[c]].mean(axis=0) for c in clusters]) if clusters else np.zeros((0, X.shape[1]))
    sizes = np.array([len(members[c]) for c in clusters], dtype=np.float64)
    questions: list[dict] = []

    # 1) İki grup aynı kişi mi? İki grubun yüzleri arasındaki ortalama benzerlik (ortalama bağlantı).
    pairs = []
    G = means @ means.T
    if len(clusters) > 1:
        for i in range(len(clusters)):
            for j in range(i + 1, len(clusters)):
                if lo <= G[i, j] < hi:
                    pairs.append((float(G[i, j]), i, j))
    pairs.sort(reverse=True)
    for sim, i, j in pairs[:MAX_PAIRS]:
        questions.append({
            "kind": "pair",
            "a": person_ids[clusters[i]],
            "b": person_ids[clusters[j]],
            "similarity": round(sim, 3),
        })

    # 2) Bu yüz gerçekten bu gruba mı ait? Kendi grubuna zayıf bağlı ya da başka gruba neredeyse
    #    aynı yakınlıkta olan yüzler.
    S = X @ means.T  # (N, küme sayısı): her yüzün her gruba ortalama benzerliği
    flagged = []
    for ci, c in enumerate(clusters):
        idx = members[c]
        if len(idx) < 3:
            continue
        # Yüzün kendisi hariç kendi grubuna ortalama benzerliği.
        own = (S[idx, ci] * sizes[ci] - 1.0) / (sizes[ci] - 1)
        others = S[idx].copy()
        others[:, ci] = -np.inf
        # Bu grupla zaten "aynı kişi mi?" diye sorulan gruplar burada sayılmaz; yoksa bölünmüş
        # bir kişinin her yüzü ayrıca sorulurdu.
        others[:, G[ci] >= lo] = -np.inf
        best = others.argmax(axis=1)
        best_sim = others[np.arange(len(idx)), best]
        for k, face in enumerate(idx):
            weak = own[k] < lo
            torn = np.isfinite(best_sim[k]) and best_sim[k] >= lo and best_sim[k] >= own[k] - 0.05
            if weak or torn:
                # Belirsizlik: kendi grubuna benzerlik ile en yakın başka gruba benzerlik arasındaki fark.
                margin = float(own[k] - max(best_sim[k] if np.isfinite(best_sim[k]) else lo, lo))
                flagged.append((margin, int(face), ci, int(best[k]), float(own[k]), float(best_sim[k])))
    flagged.sort()
    for margin, face, ci, bi, own_sim, other_sim in flagged[:MAX_MEMBERS]:
        q = {
            "kind": "member",
            "face": face,
            "person": person_ids[clusters[ci]],
            "similarity": round(own_sim, 3),
        }
        if np.isfinite(other_sim) and other_sim >= lo:
            q["other"] = person_ids[clusters[bi]]
            q["otherSimilarity"] = round(other_sim, 3)
        questions.append(q)

    # 3) Eşleşmeyen bu yüzler aynı kişi mi? Kendi aralarında ortalama benzerliği kararsız bölgede
    #    olan eşleşmeyen yüz grupları (üst sınırı geçenler eşik adımında zaten kişi oldu).
    noise = np.flatnonzero(labels == -1)
    in_group: set[int] = set()
    if len(noise) >= 2:
        from .threshold import average_linkage_groups

        sub = average_linkage_groups(X[noise], lo)
        found = []
        for g in np.unique(sub):
            idx = noise[sub == g]
            if len(idx) < 2:
                continue
            total = X[idx].sum(axis=0)
            sim = float((total @ total - len(idx)) / (len(idx) * (len(idx) - 1)))
            found.append((len(idx), sim, [int(i) for i in idx[:50]]))
        found.sort(reverse=True)
        for size, sim, faces in found[:MAX_GROUPS]:
            questions.append({"kind": "group", "faces": faces, "size": size, "similarity": round(sim, 3)})
            in_group.update(faces)

    # 4) Eşleşmeyen bu yüz bir kişiye mi ait? En yakın gruba benzerliği kararsız bölgede.
    candidates = []
    for face in noise if clusters else []:
        if int(face) in in_group:
            continue
        ci = int(S[face].argmax())
        sim = float(S[face, ci])
        if lo <= sim < hi:
            candidates.append((sim, int(face), ci))
    candidates.sort(reverse=True)
    for sim, face, ci in candidates[:MAX_UNMATCHED]:
        questions.append({
            "kind": "unmatched",
            "face": face,
            "person": person_ids[clusters[ci]],
            "similarity": round(sim, 3),
        })

    for n, q in enumerate(questions):
        q["id"] = f"q{n + 1}"
    return questions
