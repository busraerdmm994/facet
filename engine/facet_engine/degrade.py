"""Laboratuvar için yapay zorluk üreticileri: düşük ışık, düşük çözünürlük, bulanıklık."""

from __future__ import annotations

import cv2
import numpy as np

from .preprocess import gamma_correct


def low_light(image: np.ndarray, gamma: float = 2.2, noise_sigma: float = 6.0, seed: int = 0) -> np.ndarray:
    """Gamma ile karartır, sensör gürültüsüne benzeyen Gauss gürültüsü ekler."""
    dark = gamma_correct(image, 1.0 / gamma).astype(np.float32)
    noise = np.random.default_rng(seed).normal(0.0, noise_sigma, dark.shape)
    return np.clip(dark + noise, 0, 255).astype(np.uint8)


def low_resolution(image: np.ndarray, short_side: int = 24) -> np.ndarray:
    """Yüzü short_side piksele küçültüp tekrar büyütür; ayrıntı kaybolur, boyut aynı kalır."""
    h, w = image.shape[:2]
    scale = short_side / min(h, w)
    small = cv2.resize(image, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)


def motion_blur(image: np.ndarray, length: int = 9) -> np.ndarray:
    kernel = np.zeros((length, length), dtype=np.float32)
    kernel[length // 2, :] = 1.0 / length
    return cv2.filter2D(image, -1, kernel)


CONDITIONS = {
    "normal": lambda img: img,
    "lowlight": low_light,
    "lowres": low_resolution,
    "blur": motion_blur,
}
