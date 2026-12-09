# Sanal Deney Masası: Android uygulaması

Bu klasör, Sanal Deney Masası'nı Android uygulamasına (APK) çevirmek için gereken her şeyi içeriyor.
APK, GitHub'ın sunucularında otomatik olarak derlenir. Bilgisayarına bir şey kurman gerekmez.

## APK'yı alma

1. github.com'da ücretsiz bir hesap aç ve yeni bir depo (repository) oluştur, örneğin `sanal-deney-masasi`.
2. Deponun sayfasında "uploading an existing file" bağlantısına tıkla ve bu klasörün içindeki
   her şeyi sürükleyip bırak (önce zip'i bir klasöre çıkar).
   `.github` klasörü gizli olduğu için bazen yüklenmez. Yüklenmediyse: "Add file > Create new file" de,
   dosya adına `.github/workflows/apk.yml` yaz ve bu klasördeki aynı dosyanın içeriğini yapıştır.
3. "Commit changes" de.
4. Üstteki **Actions** sekmesine gir. "APK oluştur" işi kendiliğinden başlar, 5–8 dakika sürer.
5. İş yeşil tik alınca üstüne tıkla, sayfanın altındaki **Artifacts** kısmından
   `sanal-deney-masasi-apk` dosyasını indir. Zip'i ayıkla (Extract), içinden `sanal-deney-masasi.apk` çıkar.

## Telefona kurma

1. APK'yı telefona at (WhatsApp, Drive ya da kabloyla).
2. Dosyaya dokun. Telefon "bilinmeyen kaynaklardan yükleme" izni isterse, bu dosyayı açtığın
   uygulamaya (Dosyalar, Chrome vb.) izin ver.
3. "Yükle" de. Uygulama ana ekranda "Sanal Deney Masası" adıyla çıkar.

Aynı APK'yı arkadaşlarına da gönderebilirsin.

## Güncelleme

Uygulamayı güncellemek için sadece `www/index.html` dosyasını yenisiyle değiştir.
GitHub yeni APK'yı kendisi derler. Telefonda yeni APK'yı kurunca eski sürümün üstüne yazar,
kayıtlı devren kaybolmaz.

## 3D görünüm

Breadboard'un altındaki **3D görünüm** düğmesi devreyi 3 boyutlu açar. Tek parmakla sürükleyerek
360 derece döndürebilir, iki parmakla yakınlaştırabilirsin. Devrede yaptığın her değişiklik
(LED'in yanması, anahtarın 0/1 olması) 3D görünümde de anında görünür. 3D çizim için
`www/lib` klasöründeki three.js kütüphanesi kullanılır, internet gerekmez.

## iPhone için web sürümü

iPhone'da APK kurulamadığı için uygulama GitHub Pages'te web sitesi olarak da yayınlanır.

1. Bir kereliğine: deponun **Settings > Pages** sayfasında "Source" kısmını **GitHub Actions** yap.
2. Her güncellemede "Web sürümünü yayınla" işi kendiliğinden çalışır. Adres:
   `https://omerarslan1623.github.io/Sanal-Deney-Masasi/`
3. iPhone'da bu adresi **Safari**'de aç, paylaş düğmesine dokun, **Ana Ekrana Ekle** de.
   Uygulama ana ekranda simgesiyle çıkar, bir kez açıldıktan sonra internetsiz de çalışır.

## İmza anahtarı

`android-imza/debug.keystore` her derlemede APK'yı aynı anahtarla imzalar. Bu dosyayı silme ya da değiştirme;
değişirse telefondaki uygulama güncellenemez, önce silinmesi gerekir. Bu anahtar herkese açık bir depodadır,
yani mağazaya koyulacak bir uygulama için değil, kendi aramızda paylaşmak için uygundur.

## Yapılacaklar: depoyu herkese açmadan önce imza anahtarı

APK'yı imzalayan anahtar şu an `android-imza/debug.keystore` dosyasında. Depo herkese açık olursa
başkası da senin uygulamanın üstüne kurulabilen bir APK imzalayabilir. Derleme artık anahtarı
GitHub Secrets'tan okuyabiliyor; eklemezsen eskisi gibi dosyadan okur, hiçbir şey bozulmaz.

1. Anahtarı base64 metnine çevir (bilgisayarda): `base64 -w0 android-imza/debug.keystore`
2. GitHub'da deponun Settings > Secrets and variables > Actions sayfasında "New repository secret" de.
   Adı `IMZA_ANAHTARI`, değeri az önceki metin olsun.
3. `android-imza/debug.keystore` dosyasını depodan sil.
4. Dosya eski kayıtlarda yine görünür. Bu yüzden ya depo geçmişini temizle ya da yeni bir anahtar oluştur.
   Yeni anahtar seçersen uygulamayı kurmuş olanlar eskisini silip yenisini kurmalı (kayıtlı devreler silinir).

## Yapılacaklar: web sürümünü açmak (iPhone'lar için)

1. Settings > en altta "Change visibility" ile depoyu Public yap.
2. Settings > Pages > Source: "GitHub Actions" seç.
3. Bir sonraki güncellemede web sürümü https://omerarslan1623.github.io/Sanal-Deney-Masasi/ adresinde açılır.
   Kare kodları telefonun kendi kamerasıyla okutmak da o zaman çalışır.
