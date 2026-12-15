"""Ön işleme: boyutlandırma ve aydınlatma düzeltme."""

from __future__ import annotations

import cv2
import numpy as np


def resize_max_side(image: np.ndarray, max_side: int = 1600) -> tuple[np.ndarray, float]:
    """Uzun kenarı max_side'ı geçen görüntüyü küçültür. (görüntü, ölçek) döner."""
    h, w = image.shape[:2]
    scale = min(1.0, max_side / max(h, w))
    if scale == 1.0:
        return image, 1.0
    resized = cv2.resize(image, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)
    return resized, scale


def clahe_luminance(image_bgr: np.ndarray, clip_limit: float = 2.0, tile: int = 8) -> np.ndarray:
    """Renkleri bozmadan yalnızca parlaklık kanalına CLAHE uygular (LAB uzayında L kanalı)."""
    lab = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=(tile, tile))
    return cv2.cvtColor(cv2.merge((clahe.apply(l), a, b)), cv2.COLOR_LAB2BGR)


def gamma_correct(image: np.ndarray, gamma: float) -> np.ndarray:
    """I_out = 255 * (I_in / 255) ** (1 / gamma). gamma > 1 aydınlatır, < 1 karartır."""
    table = (255.0 * (np.arange(256) / 255.0) ** (1.0 / gamma)).clip(0, 255).astype(np.uint8)
    return cv2.LUT(image, table)
