"""LFW'den laboratuvar ve deneme için 'her klasör bir kişi' yapısında alt küme hazırlar.

Kullanım:
  python scripts/make_lfw_subset.py --out datasets/lfw_subset --people 30 --per-person 12

İlk çalıştırmada scikit-learn LFW'yi (~230 MB) kullanıcı klasöründeki scikit_learn_data altına indirir.
Orijinal 250x250 renkli LFW kareleri olduğu gibi kopyalanır (kırpılmamış), böylece yüz tespiti de sınanır.
"""

from __future__ import annotations

import argparse
import random
import shutil
from pathlib import Path

from sklearn.datasets._lfw import _check_fetch_lfw


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="datasets/lfw_subset")
    ap.add_argument("--people", type=int, default=30)
    ap.add_argument("--per-person", type=int, default=12)
    args = ap.parse_args()

    _, folder = _check_fetch_lfw(funneled=True, download_if_missing=True)
    people = [p for p in Path(folder).iterdir() if p.is_dir()]
    people.sort(key=lambda p: -len(list(p.glob("*.jpg"))))
    rng = random.Random(0)
    out = Path(args.out)
    written = 0
    for person in people[: args.people]:
        imgs = sorted(person.glob("*.jpg"))
        rng.shuffle(imgs)
        target = out / person.name
        target.mkdir(parents=True, exist_ok=True)
        for img in imgs[: args.per_person]:
            shutil.copy2(img, target / img.name)
            written += 1
    print(f"{min(len(people), args.people)} kişi, {written} fotoğraf -> {out.resolve()}")


if __name__ == "__main__":
    main()
