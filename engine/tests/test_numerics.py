import numpy as np
import pytest
from sklearn.decomposition import PCA as SkPCA
from sklearn.metrics import adjusted_rand_score, normalized_mutual_info_score

from facet_engine.align import ARCFACE_TEMPLATE, alignment_error, umeyama
from facet_engine.cluster import cluster
from facet_engine.degrade import low_light, low_resolution
from facet_engine.metrics import adjusted_rand_index, evaluate, normalized_mutual_info, purity
from facet_engine.quality import assess
from facet_engine.reduce import PCA


def test_umeyama_recovers_known_similarity():
    theta, s, t = np.deg2rad(17), 1.8, np.array([12.0, -5.0])
    R = np.array([[np.cos(theta), -np.sin(theta)], [np.sin(theta), np.cos(theta)]])
    src = ARCFACE_TEMPLATE
    dst = (s * (R @ src.T)).T + t
    M = umeyama(src, dst)
    np.testing.assert_allclose(M[:, :2], s * R, atol=1e-9)
    np.testing.assert_allclose(M[:, 2], t, atol=1e-9)


def test_alignment_error_is_zero_for_exact_template():
    M = umeyama(ARCFACE_TEMPLATE, ARCFACE_TEMPLATE)
    assert alignment_error(ARCFACE_TEMPLATE, M) == pytest.approx(0.0, abs=1e-9)


def test_pca_matches_sklearn_up_to_sign():
    X = np.random.default_rng(0).normal(size=(200, 20)) @ np.random.default_rng(1).normal(size=(20, 20))
    ours = PCA(5).fit(X)
    ref = SkPCA(5).fit(X)
    for a, b in zip(ours.components_, ref.components_):
        assert abs(abs(a @ b) - 1.0) < 1e-8
    np.testing.assert_allclose(ours.explained_variance_ratio_, ref.explained_variance_ratio_, rtol=1e-8)


def test_metrics_match_sklearn():
    rng = np.random.default_rng(3)
    true = rng.integers(0, 6, 300)
    pred = np.where(rng.random(300) < 0.8, true, rng.integers(0, 8, 300))
    assert adjusted_rand_index(true, pred) == pytest.approx(adjusted_rand_score(true, pred))
    assert normalized_mutual_info(true, pred) == pytest.approx(normalized_mutual_info_score(true, pred))


def test_purity_perfect_and_noise_penalty():
    true = np.array([0, 0, 1, 1, 2, 2])
    assert purity(true, true) == 1.0
    all_noise = evaluate(true, np.full(6, -1))
    # Her şey gürültü: saflık yanıltıcı biçimde 1 olur, ARI ise bunu cezalandırır.
    assert all_noise.purity == 1.0
    assert all_noise.ari <= 0.0


def test_hdbscan_separates_synthetic_people():
    rng = np.random.default_rng(7)
    centers = rng.normal(size=(4, 16)) * 5
    X = np.vstack([c + rng.normal(scale=0.3, size=(25, 16)) for c in centers])
    true = np.repeat(np.arange(4), 25)
    result = cluster(X, min_cluster_size=5, min_samples=3)
    assert result.person_count == 4
    assert evaluate(true, result.labels).ari > 0.95


def test_quality_drops_after_degradation():
    rng = np.random.default_rng(0)
    face = (rng.random((112, 112, 3)) * 255).astype(np.uint8)
    face = np.clip(face.astype(int) // 2 + 64, 0, 255).astype(np.uint8)
    sharp = assess(face, box_short_side=110).score
    assert assess(low_resolution(face, 16), box_short_side=110).score < sharp
    assert assess(low_light(face), box_short_side=110).score < sharp


def test_merge_intervals_joins_close_sightings():
    from facet_engine.pipeline import merge_intervals

    spans = merge_intervals([1.0, 1.5, 2.0, 9.0, 9.4], gap=2.5, pad=0.2)
    assert spans == [[0.8, 2.2], [8.8, 9.6]]


def test_review_asks_about_uncertain_cases():
    from facet_engine.reduce import l2_normalize
    from facet_engine.review import build_questions

    rng = np.random.default_rng(11)
    d = 64
    base = l2_normalize(rng.normal(size=(3, d)))
    # Kişi A iki gruba bölünmüş (0 ve 1), kişi B ayrı (2).
    def faces(center, n, noise=0.12):
        return l2_normalize(center + rng.normal(scale=noise, size=(n, d)))
    A1, A2, B = faces(base[0], 10), faces(base[0], 10), faces(base[1], 10)
    # B'nin içine A'ya benzeyen bir yüz karışmış; ayrıca A'ya yakın bir eşleşmeyen yüz var.
    odd = faces(base[0], 1)
    stray = faces(base[0], 1)
    far = faces(base[2], 1)
    X = np.vstack([A1, A2, B, odd, stray, far])
    labels = np.array([0] * 10 + [1] * 10 + [2] * 10 + [2] + [-1, -1])
    ids = {0: "p1", 1: "p2", 2: "p3"}
    qs = build_questions(X, labels, ids, "arcface")

    # Kesin aynı olan çift (benzerlik üst sınırın üstünde) sorulmaz: onu eşik adımı birleştirir.
    assert [q for q in qs if q["kind"] == "pair"] == []

    # Kararsız bölgede kalan bir çift sorulur.
    for w in np.linspace(0.2, 0.9, 36):
        center = l2_normalize((w * base[0] + (1 - w) * base[2])[None])[0]
        A3 = faces(center, 10)
        Y = np.vstack([A1, A3])
        sim = float(Y[:10].mean(0) @ Y[10:].mean(0))
        if 0.28 <= sim <= 0.37:
            break
    gray = build_questions(Y, np.array([0] * 10 + [1] * 10), {0: "p1", 1: "p2"}, "arcface")
    assert [(q["kind"], q["a"], q["b"]) for q in gray if q["kind"] == "pair"] == [("pair", "p1", "p2")]
    members = [q for q in qs if q["kind"] == "member"]
    assert [q["face"] for q in members] == [30]
    assert members[0]["person"] == "p3" and members[0]["other"] in {"p1", "p2"}
    # A'ya çok benzeyen eşleşmeyen yüz sorulmaz (eşik adımı ekler); A'dan uzak yüz de sorulmaz.
    assert [q for q in qs if q["kind"] == "unmatched"] == []
    # Eigenfaces için güvenilir bir eşik yok: soru üretilmez.
    assert build_questions(X, labels, ids, "eigenfaces") == []


def test_threshold_step_same_ask_new():
    from facet_engine.reduce import l2_normalize
    from facet_engine.threshold import apply_thresholds

    rng = np.random.default_rng(5)
    d = 64
    base = l2_normalize(rng.normal(size=(4, d)))

    def faces(center, n, noise=0.1):
        return l2_normalize(center + rng.normal(scale=noise, size=(n, d)))

    # Kişi A iki gruba bölünmüş; kişi B'nin grubuna C'den bir yüz karışmış; kişi D'nin 6 yüzü hiç küme olmamış.
    X = np.vstack([faces(base[0], 8), faces(base[0], 8), faces(base[1], 8), faces(base[2], 1), faces(base[3], 6)])
    labels = np.array([0] * 8 + [1] * 8 + [2] * 8 + [2] + [-1] * 6)
    new, st = apply_thresholds(X, labels, min_cluster_size=2, recognizer="arcface")

    assert len(set(new[:16].tolist())) == 1 and new[0] != -1  # A birleşti
    assert new[24] == -1  # C'nin yüzü B'den çıkarıldı
    assert len(set(new[25:].tolist())) == 1 and new[25] not in (-1, new[0], new[16])  # D yeni kişi
    assert (st.merged, st.ejected, st.created, st.created_faces) == (1, 1, 1, 6)
    # Eşiği bilinmeyen modelde hiçbir şey değişmez.
    same, _ = apply_thresholds(X, labels, 2, "eigenfaces")
    assert (same == labels).all()
