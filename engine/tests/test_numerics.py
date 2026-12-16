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
