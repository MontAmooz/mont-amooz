# اپ Android مُنت‌آموز (TWA)

> طبق [ADR-0020](../docs/adr/0020-mobile-strategy.md): اپ Android یک **Trusted Web Activity** روی همان PWA است (بدون کد نیتیو، بدون کدبیس دوم).
> وضعیت: **اسکلت آماده؛ build و انتشار به دامنه، کلید امضا و حساب‌های فروشگاه مالک وابسته است.**

## پیش‌نیازهایی که مالک باید بدهد

| مورد | چرا |
|---|---|
| دامنهٔ نهایی + HTTPS | `host` در `twa-manifest.json` و Digital Asset Links بدون آن معتبر نیست |
| کلید امضا (keystore) | امضای APK/AAB؛ اثر انگشت SHA-256 آن در `assetlinks.json` می‌رود |
| حساب Google Play / بازار / مایکت | انتشار نسخه |

## مراحل ساخت (پس از آماده‌شدن موارد بالا)

```bash
# ۱) دامنه و آیکون‌ها را در android/twa-manifest.json اصلاح کنید (host، iconUrl، …).
# ۲) پروژهٔ Gradle را از روی manifest بسازید (یک بار؛ خروجی داخل android/ می‌ماند):
bunx @bubblewrap/cli init --manifest android/twa-manifest.json
# ۳) خروجی امضاشده بگیرید:
bunx @bubblewrap/cli build
#    → app-release-signed.apk و app-release-bundle.aab
```

Bubblewrap در اولین اجرا ممکن است JDK/Gradle را خودش دانلود کند؛ این ماشین Android SDK (`~/Android/Sdk`) و Java 21 دارد.

## Digital Asset Links (اجباری برای حذف نوار مرورگر)

اثر انگشت کلید را بگیرید:

```bash
keytool -list -v -keystore android.keystore -alias android | grep SHA256
```

و روی دامنه سرو کنید: `https://<domain>/.well-known/assetlinks.json`

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": { "namespace": "android_app", "package_name": "ir.montamooz.app", "sha256_cert_fingerprints": ["<SHA256>"] }
}]
```

در Next این فایل را در `public/.well-known/assetlinks.json` بگذارید (پس از رسیدن اثر انگشت واقعی؛ فایل جعلی ساخته نمی‌شود).

## تست

```bash
adb install -r app-release-signed.apk
# سپس: باز شدن بدون نوار مرورگر (نشانهٔ assetlinks معتبر)، ورود، خواندن جزوه، کتابخانه.
```

## دامنهٔ این تسک

این اسکلت قصد دارد قبل از رسیدن دامنه/کلید/حساب، همه‌چیزِ فنی را آماده کند. ساخت APK واقعی، امضا و انتشار در فروشگاه‌ها در `PL-15` و با مالک انجام می‌شود؛ هیچ حساب فروشگاهی یا کلیدی در این ریپو نیست.
