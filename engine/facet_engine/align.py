"""Yüz hizalama: 5 landmark noktasından benzerlik dönüşümünü en küçük karelerle kestirir.

Hazır cv2.estimateAffinePartial2D yerine Umeyama (1991) yöntemi elle uygulanır:
kaynak noktaları (göz, burun, ağız köşeleri) referans şablona taşıyan
s·R·x + t dönüşümünü, karesel hatayı en aza indirecek şekilde SVD ile bulur.
"""

from __future__ import annotations

import cv2
import numpy as np

#: ArcFace'in 112x112 kırpma şablonu: sol göz, sağ göz, burun, ağzın sol ve sağ köşesi.
ARCFACE_TEMPLATE = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    dtype=np.float64,
)


def umeyama(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """src noktalarını dst'ye taşıyan 2x3 benzerlik matrisini döner (ölçek, dönme, öteleme).

    min_{s,R,t} sum_i || dst_i - (s R src_i + t) ||^2
    """
    src = np.asarray(src, dtype=np.float64)
    dst = np.asarray(dst, dtype=np.float64)
    n, dim = src.shape

    mu_src, mu_dst = src.mean(axis=0), dst.mean(axis=0)
    src_c, dst_c = src - mu_src, dst - mu_dst
    var_src = (src_c**2).sum() / n

    # Kovaryans matrisi ve SVD.
    cov = dst_c.T @ src_c / n
    U, S, Vt = np.linalg.svd(cov)

    # Yansıma yerine dönme elde etmek için işaret düzeltmesi.
    D = np.eye(dim)
    if np.linalg.det(U) * np.linalg.det(Vt) < 0:
        D[-1, -1] = -1

    R = U @ D @ Vt
    scale = np.trace(np.diag(S) @ D) / var_src
    t = mu_dst - scale * R @ mu_src
    return np.hstack([scale * R, t[:, None]])


def align_face(image: np.ndarray, landmarks: np.ndarray, size: int = 112) -> np.ndarray:
    """Landmark'lara göre yüzü şablona hizalayıp size x size kırpma döner.

    5 nokta verilirse tam şablon, yalnızca 2 göz verilirse (Haar) şablonun göz noktaları kullanılır.
    """
    template = ARCFACE_TEMPLATE[: len(landmarks)] * (size / 112.0)
    M = umeyama(landmarks, template)
    return cv2.warpAffine(image, M, (size, size), borderMode=cv2.BORDER_REPLICATE)


def alignment_error(landmarks: np.ndarray, M: np.ndarray, template: np.ndarray = ARCFACE_TEMPLATE) -> float:
    """Dönüşüm sonrası landmark'ların şablona ortalama uzaklığı (piksel). Poz zorluğunun bir ölçüsü."""
    pts = np.hstack([landmarks, np.ones((len(landmarks), 1))]) @ M.T
    return float(np.linalg.norm(pts - template, axis=1).mean())
