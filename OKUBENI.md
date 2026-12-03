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
   `sanal-deney-masasi-apk` dosyasını indir. İçinden `app-debug.apk` çıkar.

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
