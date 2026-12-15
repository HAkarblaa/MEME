# لمسة بيوتي (MEME)

متجر مكياج عربي باتجاه RTL: واجهة الزبائن `index.html` ولوحة الإدارة `admin.html` وإشعارات الجهاز عبر `push-sw.js`.

## التشغيل

- الواجهة ملفات ثابتة تُنشر من فرع `main` عبر GitHub Pages، فأي شي ينضاف على `main` يطلع على الموقع الحي.
- الخادم على Contabo بعنوان `https://adam.hakrb.cc`. كود الاتصال به في `adam-api.js` و`cloud.js`، وكود الخادم في `server/`.
- الصفحات `contabo-test.html` و`contabo-admin-test.html` و`cloud-contabo-test.js` للتجربة فقط.

## التعديل

- الألوان والتخطيط في `style.css`.
- المنتجات والأقسام والإعلانات تُدار من لوحة الإدارة وتُحفظ على الخادم. `catalog.js` يحتوي بيانات تجريبية وأنواع الأقسام.
- الترجمة (العربية، English، کوردی) في `site-language.js`.

## الاختبارات

ملفات الاختبار في `tests/`. اختبار المتصفح يحتاج متغير `CHROME` بمسار متصفح Chrome أو Chromium:

```sh
CHROME=/path/to/chrome node tests/browser.cjs
```

المستودع عام: لا تضع أي مفتاح أو كلمة سر داخله.
