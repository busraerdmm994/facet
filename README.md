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
2. **Yüz tespiti:** YuNet / RetinaFace / MTCNN (`models.py`, sözleşme hazır)
3. **Hizalama:** 5 landmark'tan Umeyama yöntemiyle benzerlik dönüşümü, SVD ile elle (`align.py`)
4. **Kalite filtresi:** Laplacian varyansı, pozlama, boyut (`quality.py`)
5. **Öznitelik çıkarımı:** ArcFace / FaceNet / AuraFace (`models.py`, sözleşme hazır)
6. **Boyut indirgeme:** SVD ile elle yazılmış PCA, isteğe bağlı UMAP (`reduce.py`)
7. **Kümeleme:** HDBSCAN (`cluster.py`)
8. **Değerlendirme:** purity, ARI, NMI, karışıklık tablosundan elle (`metrics.py`)

## Durum

- Arayüz tüm ekranlarıyla çalışıyor ama **örnek veriyle**. Motor henüz arayüze bağlı değil.
- Motorda sayısal modüller yazıldı ve testli. Tespit ve tanıma modelleri (ONNX) henüz bağlanmadı.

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
