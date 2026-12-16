# Model dosyaları

ONNX dosyaları büyük olduğu için repoya eklenmez (`.gitignore`). Bu klasöre şu adlarla konmalıdır:

| Dosya | Görev | Boyut | Lisans | Kaynak |
|---|---|---|---|---|
| `face_detection_yunet_2023mar.onnx` | Yüz tespiti (YuNet) | ~230 KB | MIT | [opencv_zoo / face_detection_yunet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) |
| `face_recognition_sface_2021dec.onnx` | Tanıma, 128 boyut (SFace) | ~37 MB | Apache-2.0 | [opencv_zoo / face_recognition_sface](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) |
| `auraface_glintr100.onnx` | Tanıma, 512 boyut (ArcFace mimarisi) | ~250 MB | Apache-2.0 | [huggingface.co/fal/AuraFace-v1](https://huggingface.co/fal/AuraFace-v1) dosyası `glintr100.onnx` |

Haar kaskadı OpenCV ile birlikte gelir; Eigenfaces bir model dosyası kullanmaz.

```powershell
curl.exe -L -o models\face_detection_yunet_2023mar.onnx "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"
curl.exe -L -o models\face_recognition_sface_2021dec.onnx "https://github.com/opencv/opencv_zoo/raw/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx"
curl.exe -L -o models\auraface_glintr100.onnx "https://huggingface.co/fal/AuraFace-v1/resolve/main/glintr100.onnx"
```
