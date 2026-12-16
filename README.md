# Facet

Fotoğraf ve videolardaki yüzleri, önceden tanıtılmış bir kimlik veritabanına
gerek kalmadan kişi kişi gruplayan masaüstü uygulaması. Her şey kullanıcının
bilgisayarında çalışır.

Kullanıcı bir **amaç** seçer, Facet ayarları ona göre hazırlar:

| Amaç | Girdi | Çıktı |
|---|---|---|
| Arşivimi düzenle | Fotoğraf klasörü | Kişi başına klasörler |
| Kişi say | Fotoğraf klasörü | Tekil kişi sayısı, örnek yüzler |
| Kamera kaydını incele | Video | Kişi başına görünme aralıkları, ekran süresi |

**Laboratuvar** bölümü, etiketli bir veri setinde farklı model
kombinasyonlarını düşük ışık, poz ve düşük çözünürlük koşulları altında
saflık (purity), ARI ve NMI ile karşılaştırır.

## Yapı

```
app/      Electron + React + TypeScript masaüstü arayüzü
engine/   Python yüz işleme motoru
```

### Pipeline

1. **Ön işleme:** boyutlandırma, CLAHE ile aydınlatma düzeltme (`preprocess.py`)
2. **Yüz tespiti:** YuNet (derin, 5 landmark) ya da Haar kaskadı / Viola-Jones (klasik) (`models.py`)
3. **Hizalama:** landmark'lardan Umeyama yöntemiyle benzerlik dönüşümü, SVD ile elle (`align.py`)
4. **Kalite filtresi:** Laplacian varyansı, pozlama, boyut (`quality.py`)
5. **Öznitelik çıkarımı:** ArcFace (AuraFace ağırlıkları, 512), SFace (128) ya da klasik Eigenfaces (`models.py`)
6. **Boyut indirgeme:** SVD ile elle yazılmış PCA (`reduce.py`)
7. **Kümeleme:** HDBSCAN (`cluster.py`)
8. **Değerlendirme:** purity, ARI, NMI, karışıklık tablosundan elle (`metrics.py`, `evaluate.py`)

Electron, motoru alt süreç olarak başlatır ve onunla stdin/stdout üzerinden JSON satırlarıyla
konuşur (`engine/facet_engine/server.py`, `app/src/main/engine.ts`). Oturumlar kullanıcı veri
klasöründe (`%APPDATA%\Facet\facet-data`) saklanır.

## Kurulum

Model dosyaları için `engine/models/README.md`'ye bakın. Laboratuvar ve deneme için LFW'den
"her klasör bir kişi" yapısında bir alt küme hazırlanabilir:

```powershell
cd engine
.\.venv\Scripts\python.exe scripts\make_lfw_subset.py --out datasets\lfw_subset --people 30 --per-person 12
```

## Çalıştırma

Arayüz:

```powershell
cd app
npm install
npm run dev
```

Motor testleri:

```powershell
cd engine
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest
```
