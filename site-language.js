(() => {
  const labels = new Map(`
اللغة|Language|زمان
عقارات|Real estate|خانووبەرە
عقارات وأعمال بناء وترميم|Real estate, construction and renovation|خانووبەرە، بیناسازی و نۆژەنکردنەوە
عقارات الرئيسية|Real estate home|سەرەتای خانووبەرە
أعمال بناء وترميم|Construction and renovation|بیناسازی و نۆژەنکردنەوە
بيوت للبيع والإيجار في محافظات العراق، وخدمات بناء وترميم وتشطيبات.|Homes for sale and rent across Iraq, plus construction and renovation services.|خانوو بۆ فرۆشتن و کرێ لە پارێزگاکانی عێراق و خزمەتگوزاری بیناسازی و نۆژەنکردنەوە.
مهارة|Mahara|مەهارە
مهارة ‖ منصة التعليم والتطوير|Mahara ‖ Learning and development platform|مەهارە ‖ پلاتفۆرمی فێربوون و پەرەپێدان
منصة التعليم والتطوير|Learning and development platform|پلاتفۆرمی فێربوون و پەرەپێدان
الرئيسية|Home|سەرەتا
القائمة|Menu|مێنیو
القائمة المختصرة|Quick menu|مێنیوی خێرا
فتح القائمة المختصرة|Open quick menu|کردنەوەی مێنیوی خێرا
إغلاق القائمة|Close menu|داخستنی مێنیو
التنقل الرئيسي|Main navigation|ڕێنیشاندەری سەرەکی
روابط سريعة|Quick links|بەستەرە خێراکان
حسابي|My account|هەژمارەکەم
الإعدادات|Settings|ڕێکخستنەکان
سياسة الخصوصية|Privacy policy|سیاسەتی تایبەتمەندی
حذف الحساب|Delete account|سڕینەوەی هەژمار
تسجيل الدخول|Sign in|چوونەژوورەوە
سجّل الدخول|Sign in|بچۆ ژوورەوە
إنشاء حساب|Create account|دروستکردنی هەژمار
إنشاء حساب جديد|Create an account|دروستکردنی هەژماری نوێ
حساب جديد|New account|هەژماری نوێ
تسجيل الخروج|Sign out|چوونەدەرەوە
دخول كضيف|Continue as guest|بەردەوامبە وەک میوان
المتابعة كضيف|Continue as guest|بەردەوامبە وەک میوان
دخول زائر|Continue as guest|بەردەوامبە وەک سەردانکەر
الاسم|Name|ناو
الاسم الكامل|Full name|ناوی تەواو
اسم المستخدم|Username|ناوی بەکارهێنەر
البريد الإلكتروني|Email|ئیمەیڵ
البريد الإلكتروني (اختياري)|Email (optional)|ئیمەیڵ (ئارەزوومەندانە)
رقم الهاتف|Phone number|ژمارەی تەلەفۆن
اسم المستخدم أو رقم الهاتف أو البريد|Username, phone number or email|ناوی بەکارهێنەر، ژمارەی تەلەفۆن یان ئیمەیڵ
اسم المستخدم أو رقم الهاتف|Username or phone number|ناوی بەکارهێنەر یان ژمارەی تەلەفۆن
رقم الهاتف أو البريد|Phone number or email|ژمارەی تەلەفۆن یان ئیمەیڵ
كلمة المرور|Password|تێپەڕەوشە
تأكيد كلمة المرور|Confirm password|دووبارەکردنەوەی تێپەڕەوشە
هل نسيت كلمة المرور؟|Forgot your password?|تێپەڕەوشەت لەبیر چووە؟
نسيت كلمة المرور؟|Forgot your password?|تێپەڕەوشەت لەبیر چووە؟
إظهار|Show|پیشاندان
إخفاء|Hide|شاردنەوە
أغلق|Close|دابخە
إغلاق|Close|داخستن
بحث|Search|گەڕان
الكل|All|هەموو
عرض الكل|View all|پیشاندانی هەموو
عرض الكل ‹|View all|پیشاندانی هەموو
رجوع|Back|گەڕانەوە
السابق|Back|پێشوو
التالي|Next|دواتر
حفظ|Save|پاشەکەوتکردن
حفظ التعديلات|Save changes|پاشەکەوتکردنی گۆڕانکارییەکان
إلغاء|Cancel|هەڵوەشاندنەوە
حذف|Delete|سڕینەوە
تعديل|Edit|دەستکاریکردن
إضافة|Add|زیادکردن
إرسال|Send|ناردن
الوصف|Description|وەسف
الترتيب|Order|ڕیزبەندی
الحالة|Status|دۆخ
السعر|Price|نرخ
الإشعارات|Notifications|ئاگادارکردنەوەکان
المفضلة|Favorites|دڵخوازەکان
إدارة المحتوى|Manage content|بەڕێوەبردنی ناوەڕۆک
لوحة الإدارة|Admin dashboard|تەختەی بەڕێوەبەر
تحتاج صلاحية الأدمن.|Administrator access is required.|دەسەڵاتی بەڕێوەبەر پێویستە.
بانتظار المراجعة|Pending review|چاوەڕێی پێداچوونەوە
مقبول|Approved|پەسەندکراو
مرفوض|Rejected|ڕەتکراوە
قبول|Approve|پەسەندکردن
رفض|Reject|ڕەتکردنەوە
جاري التحميل…|Loading…|باردەکرێت…
جارٍ فتح عقارات…|Opening Real Estate…|خانووبەرە دەکرێتەوە…
هلا بيك في|Welcome to|بەخێربێیت بۆ
هلا بيك من جديد|Welcome back|بەخێربێیتەوە
سجّل دخولك وتابع إعلاناتك وطلباتك.|Sign in to manage your listings and requests.|بچۆ ژوورەوە بۆ بەڕێوەبردنی ڕیکلام و داواکارییەکانت.
شراء|Buy|کڕین
بيع|Sell|فرۆشتن
إيجار|Rent|کرێ
بيوت للبيع|Homes for sale|خانوو بۆ فرۆشتن
بيوت للإيجار|Homes for rent|خانوو بۆ کرێ
للبيع|For sale|بۆ فرۆشتن
للإيجار|For rent|بۆ کرێ
الخريطة|Map|نەخشە
عرض الخريطة|View map|پیشاندانی نەخشە
عرض القائمة|View list|پیشاندانی لیست
البحث على الخريطة|Search the map|گەڕان لەسەر نەخشە
العقارات على الخريطة|Properties on the map|خانووبەرە لەسەر نەخشە
موقعي الحالي|My current location|شوێنی ئێستام
اكتشف العقارات القريبة منك|Find properties near you|خانووبەرەی نزیک بدۆزەوە
الاتجاهات إلى العقار|Directions to the property|ڕێگا بۆ خانووبەرەکە
المحافظة|Governorate|پارێزگا
كل المحافظات|All governorates|هەموو پارێزگاکان
ابحث عن عقار|Search properties|گەڕان بۆ خانووبەرە
ابحث عن عقار في أي محافظة...|Search in any governorate…|لە هەر پارێزگایەکدا بگەڕێ…
اسم العقار أو المنطقة|Property name or area|ناوی خانووبەرە یان ناوچە
تصفية|Filter|پاڵاوتن
نتائج البحث|Search results|ئەنجامەکانی گەڕان
حالة العقار|Property status|دۆخی خانووبەرە
متاح|Available|بەردەستە
محجوز|Reserved|گیراوە
مؤجّر|Rented|بەکرێدراو
مباع|Sold|فرۆشراو
المساحة|Area|ڕووبەر
أقل مساحة|Minimum area|کەمترین ڕووبەر
أعلى سعر|Maximum price|زۆرترین نرخ
عدد الغرف|Number of rooms|ژمارەی ژوورەکان
غرف النوم|Bedrooms|ژوورەکانی نووستن
التأثيث|Furnishing|کەلوپەل
مفروش|Furnished|بە کەلوپەل
غير مفروش|Unfurnished|بێ کەلوپەل
الإيجار الشهري|Monthly rent|کرێی مانگانە
بيوت مختارة|Featured homes|خانووە هەڵبژێردراوەکان
ماكو عقارات تطابق البحث. جرّب خيارات ثانية.|No properties match. Try different filters.|هیچ خانووبەرەیەک نەدۆزرایەوە. هەڵبژاردەی تر تاقی بکەرەوە.
أضف إعلان|Add listing|زیادکردنی ڕیکلام
أضف إعلان عقار|Add a property listing|زیادکردنی ڕیکلامی خانووبەرە
تعديل إعلان عقار|Edit property listing|دەستکاریکردنی ڕیکلامی خانووبەرە
صور العقار|Property photos|وێنەکانی خانووبەرە
أضف صورة|Add photo|زیادکردنی وێنە
عنوان الإعلان|Listing title|ناونیشانی ڕیکلام
الحي|Neighborhood|گەڕەک
السعر بالدينار|Price in IQD|نرخ بە دینار
المساحة بالمتر|Area in square meters|ڕووبەر بە مەتر دووجا
عدد الحمامات|Bathrooms|ژمارەی حەمامەکان
عدد الطوابق|Floors|ژمارەی نهۆمەکان
رقم الاتصال|Contact phone|ژمارەی پەیوەندی
تفاصيل العقار|Property details|وردەکاری خانووبەرە
المعلومات الأساسية|Basic information|زانیارییە سەرەتاییەکان
المعاينة والإرسال|Preview and submit|پێشبینین و ناردن
معاينة إعلانك|Preview your listing|پێشبینینی ڕیکلامەکەت
إرسال للمراجعة|Submit for review|ناردن بۆ پێداچوونەوە
أعمالنا|Our work|کارەکانمان
آخر أعمالنا|Recent projects|نوێترین کارەکانمان
معرض أعمالنا|Project gallery|پێشانگای کارەکانمان
كل المشاريع|All projects|هەموو پڕۆژەکان
خدمات البناء|Construction services|خزمەتگوزارییەکانی بیناسازی
استعرض خدماتنا|Browse our services|خزمەتگوزارییەکانمان ببینە
اطلب خدمة بناء|Request construction services|داوای خزمەتگوزاری بیناسازی بکە
بغداد|Baghdad|بەغدا
البصرة|Basra|بەسرە
نينوى|Nineveh|نەینەوا
أربيل|Erbil|هەولێر
السليمانية|Sulaymaniyah|سلێمانی
دهوك|Duhok|دهۆک
كركوك|Kirkuk|کەرکووک
الأنبار|Anbar|ئەنبار
صلاح الدين|Saladin|سەلاحەدین
ديالى|Diyala|دیالە
واسط|Wasit|واسیت
بابل|Babylon|بابل
كربلاء|Karbala|کەربەلا
النجف|Najaf|نەجەف
القادسية|Al-Qadisiyah|قادسیە
المثنى|Al-Muthanna|موسەننا
ذي قار|Dhi Qar|زیقار
ميسان|Maysan|میسان
حلبجة|Halabja|هەڵەبجە
الدورات|Courses|خولەکان
دوراتي|My courses|خولەکانم
دوراتي المسجّل بها|Courses I’m enrolled in|خولە تۆمارکراوەکانم
الدورات المنشورة|Published courses|خولە بڵاوکراوەکان
دورات المعاينة|Preview courses|خولەکانی پێشبینین
تفاصيل الدورة|Course details|وردەکاری خول
الدورة|Course|خول
عرض الدورة|View course|بینینی خول
التسجيل بالدورة|Enroll in course|تۆمارکردن لە خول
مواد الدورة|Course materials|بابەتەکانی خول
دروس الدورة|Course lessons|وانەکانی خول
إدارة الدورات|Manage courses|بەڕێوەبردنی خولەکان
رجوع لإدارة الدورات|Back to course management|گەڕانەوە بۆ بەڕێوەبردنی خولەکان
إدارة حسابات الطلاب|Manage student accounts|بەڕێوەبردنی هەژماری خوێندکاران
حسابات الطلاب|Student accounts|هەژماری خوێندکاران
طلبات الانضمام|Enrollment requests|داواکارییەکانی بەشداریکردن
طلب الانضمام|Request enrollment|داوای بەشداریکردن
جدول التعلّم|Study schedule|خشتەی فێربوون
الجلسات القادمة|Upcoming sessions|دانیشتنەکانی داهاتوو
تقدّم الدورة|Course progress|پێشکەوتنی خول
الشهادات|Certificates|بڕوانامەکان
الشهادات ‹|Certificates|بڕوانامەکان
الإعدادات ‹|Settings|ڕێکخستنەکان
تعديل بيانات الحساب|Edit account details|دەستکاریکردنی زانیاری هەژمار
أضف دورة|Add a course|زیادکردنی خول
السعر بالدينار العراقي (0 للمجانية)|Price in IQD (0 for free)|نرخ بە دیناری عێراقی (٠ بۆ خۆڕایی)
حفظ مسودة|Save draft|پاشەکەوتکردنی ڕەشنووس
مسودة|Draft|ڕەشنووس
منشورة|Published|بڵاوکراوە
نشر الدورة|Publish course|بڵاوکردنەوەی خول
إلغاء النشر|Unpublish|لابردنی بڵاوکراوە
مجانية|Free|خۆڕایی
النوع|Type|جۆر
كتابة|Text|نووسین
النص|Text|دەق
فيديو|Video|ڤیدیۆ
صوت|Audio|دەنگ
صورة|Image|وێنە
ملف|File|پەڕگە
الفيديوهات|Videos|ڤیدیۆکان
إضافة فيديو أو ملف أو صورة|Add video, file or image|زیادکردنی ڤیدیۆ، پەڕگە یان وێنە
أضف دورة أولاً حتى ترفع مادة إلها.|Create a course before uploading materials.|سەرەتا خولێک دروست بکە، پاشان بابەت باربکە.
أضف مادة للدورة|Add course material|زیادکردنی بابەت بۆ خول
اختار دورة ونوع المادة، ثم ارفع الملف.|Choose a course and material type, then upload the file.|خول و جۆری بابەت هەڵبژێرە، پاشان پەڕگەکە باربکە.
اسم المادة|Material title|ناوی بابەت
اختر الملف (إلى 50 MiB)|Choose a file (up to 50 MiB)|پەڕگە هەڵبژێرە (تا ٥٠ MiB)
إضافة المادة|Add material|زیادکردنی بابەت
اكتب اسم المادة.|Enter the material title.|ناوی بابەت بنووسە.
اكتب نص المادة.|Enter the material text.|دەقی بابەت بنووسە.
جاري رفع الملف…|Uploading file…|پەڕگە بار دەکرێت…
تمت إضافة المادة.|Material added.|بابەت زیاد کرا.
اختار ملفاً بالنوع المناسب وحجمه لا يتجاوز 50 MiB.|Choose a supported file up to 50 MiB.|پەڕگەیەکی پشتگیریکراو تا ٥٠ MiB هەڵبژێرە.
فتح الملف|Open file|کردنەوەی پەڕگە
عرض المحتوى|View content|بینینی ناوەڕۆک
ثبّت عقارات|Install Real Estate|دامەزراندنی خانووبەرە
ثبّت دورات|Install Courses|دامەزراندنی خولەکان
ثبّت MEME|Install MEME|دامەزراندنی MEME
إخفاء زر التثبيت|Hide install button|شاردنەوەی دوگمەی دامەزراندن
معاينة المتجر كزائر · إنت مسجّل كأدمن|Store preview as a visitor · You are signed in as admin|پێشبینینی فرۆشگا وەک میوان · تۆ وەک بەڕێوەبەر چوویتە ژوورەوە
رجوع للوحة الإدارة|Back to dashboard|گەڕانەوە بۆ داشبۆرد
معاينة المتجر · إنت مدير المتجر|Store preview · You are the store manager|پێشبینینی فرۆشگا · تۆ بەڕێوەبەری فرۆشگایت
معاينة كزائر|Visitor preview|پێشبینینی میوان
معاينة المتجر|Store preview|پێشبینینی فرۆشگا
افتح الموقع في Safari، واضغط مشاركة، ثم إضافة إلى الشاشة الرئيسية.|Open in Safari, tap Share, then Add to Home Screen.|لە Safari بیکەرەوە، هاوبەشکردن دابگرە و «زیادکردن بۆ شاشەی سەرەکی» هەڵبژێرە.
من قائمة المتصفح اختَر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.|In your browser menu, choose Install app or Add to Home Screen.|لە مێنیوی وێبگەڕ دامەزراندنی بەرنامە یان زیادکردن بۆ شاشەی سەرەکی هەڵبژێرە.
الأقسام|Categories|بەشەکان
السلة|Cart|سەبەتە
توصيل لكل المحافظات|Delivery to all governorates|گەیاندن بۆ هەموو پارێزگاکان
وصل حديثاً|New arrivals|نوێ گەیشتووەکان
عروض مميزة|Featured offers|ئۆفەرە تایبەتەکان
العروض|Offers|ئۆفەرەکان
كل المنتجات|All products|هەموو بەرهەمەکان
عرض المتجر كامل|Browse the full store|هەموو فرۆشگاکە ببینە
كل الأنواع|All types|هەموو جۆرەکان
نوع المنتج|Product type|جۆری بەرهەم
ترتيب المنتجات|Sort products|ڕیزکردنی بەرهەمەکان
الافتراضي|Default|بنەڕەتی
السعر من الأقل|Price: low to high|نرخ لە هەرزانەوە
السعر من الأعلى|Price: high to low|نرخ لە گرانەوە
بحث المنتجات|Search products|گەڕان بۆ بەرهەم
ابحثي عن منتج…|Search for a product…|بەرهەمێک بگەڕێ…
أضيفي للسلة|Add to cart|زیادکردن بۆ سەبەتە
اختاري الدرجة|Choose a shade|ڕەنگ هەڵبژێرە
الكمية|Quantity|بڕ
نفد المخزون|Out of stock|لە کۆگادا نەماوە
المنتج غير موجود|Product not found|بەرهەم نەدۆزرایەوە
صور المنتج|Product photos|وێنەکانی بەرهەم
زيادة الكمية|Increase quantity|زیادکردنی بڕ
تقليل الكمية|Decrease quantity|کەمکردنەوەی بڕ
سلتك فارغة.|Your cart is empty.|سەبەتەکەت بەتاڵە.
تسوّقي الآن|Shop now|ئێستا بکڕە
رمز الخصم|Discount code|کۆدی داشکاندن
تطبيق|Apply|جێبەجێکردن
مجموع المنتجات|Subtotal|کۆی بەرهەمەکان
رسوم التوصيل|Delivery fee|کرێی گەیاندن
الخصم|Discount|داشکاندن
الإجمالي|Total|کۆی گشتی
إكمال الطلب|Checkout|تەواوکردنی داواکاری
إتمام الطلب|Checkout|تەواوکردنی داواکاری
شراء بدون حساب|Buy without an account|کڕین بەبێ هەژمار
بيانات الاستلام|Delivery details|زانیارییەکانی گەیاندن
اختاري المحافظة|Choose a governorate|پارێزگا هەڵبژێرە
المنطقة والعنوان|Area and address|ناوچە و ناونیشان
طريقة الدفع|Payment method|شێوازی پارەدان
الدفع عند الاستلام|Cash on delivery|پارەدان لە کاتی وەرگرتن
مراجعة الطلب|Review order|پێداچوونەوەی داواکاری
تعديل العنوان|Edit address|دەستکاریکردنی ناونیشان
تأكيد الطلب|Place order|پەسەندکردنی داواکاری
رقم الطلب|Order number|ژمارەی داواکاری
تم تأكيد الطلب|Order confirmed|داواکاری پەسەند کرا
تم استلام طلبك|We received your order|داواکارییەکەت وەرگیرا
احتفظ برقم الطلب للتواصل مع المتجر.|Keep this order number to contact the store.|ژمارەی داواکاری هەڵبگرە بۆ پەیوەندی بە فرۆشگا.
أكمل الاسم والعنوان.|Enter your name and address.|ناو و ناونیشان بنووسە.
أكمل بيانات الطلب|Complete the order details|زانیاری داواکاری تەواو بکە
السلة غير صالحة|The cart is invalid|سەبەتە دروست نییە
المنتج غير متاح|Product is unavailable|بەرهەم بەردەست نییە
قيد التجهيز|Preparing|ئامادە دەکرێت
خرج للتوصيل|Out for delivery|لە ڕێگای گەیاندنە
تم التسليم|Delivered|گەیەندرا
ملغي|Cancelled|هەڵوەشێندراوە
طلباتي|My orders|داواکارییەکانم
إدارة الطلبات|Manage orders|بەڕێوەبردنی داواکارییەکان
الطلبات|Orders|داواکارییەکان
المنتجات|Products|بەرهەمەکان
القسم|Category|بەش
كل الأقسام|All categories|هەموو بەشەکان
إضافة قسم|Add category|زیادکردنی بەش
إضافة منتج|Add product|زیادکردنی بەرهەم
إضافة إعلان|Add banner|زیادکردنی ڕیکلام
إعدادات المتجر|Store settings|ڕێکخستنەکانی فرۆشگا
اسم المتجر|Store name|ناوی فرۆشگا
الكمية المتوفرة|Available quantity|بڕی بەردەست
الصورة الرئيسية|Main photo|وێنەی سەرەکی
الصورة الحالية|Current photo|وێنەی ئێستا
نظرة عامة|Overview|پوختە
مدير المتجر|Store manager|بەڕێوەبەری فرۆشگا
زبون|Customer|کڕیار
زائر|Visitor|میوان
مكياج الوجه|Face makeup|میکیاژی ڕوو
العيون|Eyes|چاوەکان
الشفاه|Lips|لێوەکان
العناية بالبشرة|Skincare|چاودێری پێست
الفرش والأدوات|Brushes and tools|فڵچە و ئامرازەکان
أو|or|یان
الرجوع لتصفح الموقع ←|Back to browsing|گەڕانەوە بۆ بینینی سایت
تصفح العقارات|Browse properties|بینینی خانووبەرەکان
بيتك… وبداية عمارك|Your home, your next project|خانووەکەت و دەستپێکی پڕۆژەکەت
بيع، شراء، إيجار وخدمات بناء بمكان واحد.|Sell, buy, rent, and find construction services in one place.|فرۆشتن، کڕین، کرێ و خزمەتگوزاری بیناسازی لە یەک شوێن.
اختار المحافظة|Choose a governorate|پارێزگا هەڵبژێرە
حدد موقعك على الخريطة|Pin your location on the map|شوێنەکەت لەسەر نەخشە دیاری بکە
لم يتم تحديد موقع بعد|No location selected yet|هێشتا شوێن دیاری نەکراوە
إنشاء الحساب وطلب موافقة الأدمن|Create an account and request approval|هەژمار دروست بکە و داوای پەسەندکردن بکە
ما عندك حساب؟|Don’t have an account?|هەژمارت نییە؟
عندك حساب؟|Already have an account?|هەژمارت هەیە؟
تحديث حالة حسابي|Refresh my account status|نوێکردنەوەی دۆخی هەژمارەکەم
رجوع لتسجيل الدخول|Back to sign in|گەڕانەوە بۆ چوونەژوورەوە
حفظ كلمة المرور|Save password|پاشەکەوتکردنی تێپەڕەوشە
العنوان|Address|ناونیشان
العنوان بالتفصيل|Full address|ناونیشانی تەواو
العنوان المفضل|Preferred address|ناونیشانی دڵخواز
الرجوع|Back|گەڕانەوە
أهلاً بك|Welcome|بەخێربێیت
حساب جديد؟|New account?|هەژماری نوێ؟
عرض السلة|View cart|بینینی سەبەتە
بانتظار التأكيد|Awaiting confirmation|چاوەڕێی پشتڕاستکردنەوە
محتويات الطلب|Order items|کاڵاکانی داواکاری
المخزون ما يكفي|Insufficient stock|کاڵا بەشی پێویست نییە
الكمية المطلوبة تتجاوز المخزون.|The requested quantity exceeds stock.|بڕی داواکراو لە بڕی کۆگا زیاترە.
الكمية غير صالحة|Invalid quantity|بڕەکە دروست نییە
طلبات كثيرة. حاول بعد دقيقة.|Too many requests. Try again in a minute.|داواکاری زۆرە. دوای خولەکێک دووبارە هەوڵ بدە.
تواصل المتجر:|Store contact:|پەیوەندی فرۆشگا:
تعذّر تحميل المتجر|Could not load the store|فرۆشگا بار نەکرا
إعادة المحاولة|Try again|دووبارە هەوڵ بدە
ماكو أقسام مضافة حالياً.|No categories yet.|هێشتا هیچ بەشێک زیاد نەکراوە.
ماكو طلبات حالياً.|No orders yet.|هێشتا هیچ داواکارییەک نییە.
ماكو منتجات للعرض حالياً.|No products to show.|بەرهەمێک بۆ پیشاندان نییە.
الطلب غير موجود|Order not found|داواکاری نەدۆزرایەوە
صفحة غير موجودة|Page not found|پەڕە نەدۆزرایەوە
الصفحة غير موجودة|Page not found|پەڕە نەدۆزرایەوە
أضف منتج|Add product|زیادکردنی بەرهەم
الوصف بالعربي|Arabic description|وەسف بە عەرەبی
الوصف بالإنجليزي|English description|وەسف بە ئینگلیزی
طلبات الزبائن|Customer orders|داواکارییەکانی کڕیاران
حالة الطلب|Order status|دۆخی داواکاری
تعديل الحساب والعنوان|Edit profile and address|دەستکاریکردنی هەژمار و ناونیشان
الدورات المنشورة تظهر هنا.|Published courses appear here.|خولە بڵاوکراوەکان لێرە دەردەکەون.
الدورة غير متاحة.|This course is unavailable.|ئەم خولە بەردەست نییە.
تعذّر تحميل الدورات. تحقق من الاتصال بخادم مهارة.|Could not load courses. Check your connection to Mahara.|خولەکان بار نەکران. پەیوەندی بە مەهارە بپشکنە.
بدء الدورة|Start course|دەستپێکردنی خول
متابعة التعلّم|Continue learning|بەردەوامبوون لە فێربوون
بحث عن دورة|Search for a course|گەڕان بۆ خول
كل الدورات|All courses|هەموو خولەکان
هذا الأسبوع|This week|ئەم هەفتەیە
ساعة|Hour|کاتژمێر
تذكير|Reminder|بیرخستنەوە
ساعات التعلّم المكتملة|Completed study hours|کاتژمێرە تەواوکراوەکانی فێربوون
تم إكمال الدرس|Mark lesson complete|وانەکە وەک تەواوکراو دیاری بکە
إلغاء علامة الاكتمال|Mark as incomplete|لابردنی نیشانەی تەواوکردن
محفوظ|Saved|پاشەکەوتکراو
مبتدئ|Beginner|دەستپێکەر
متوسط|Intermediate|مامناوەند
تصميم|Design|دیزاین
طلب المراجعة|Request review|داوای پێداچوونەوە
التعليقات والإعجاب|Comments and likes|لێدوان و بەدڵبوون
اكتب تعليق|Write a comment|لێدوانێک بنووسە
إرسال التعليق|Post comment|ناردنی لێدوان
تعذّر إكمال الطلب.|Could not complete the request.|داواکاری تەواو نەکرا.
تأخر الاتصال. جرّب مرة ثانية.|Connection timed out. Try again.|پەیوەندی دوا کەوت. دووبارە هەوڵ بدە.
السعر بالدينار العراقي|Price in Iraqi dinars|نرخ بە دیناری عێراقی
نسخة عرض محلية بصور وبيانات تجريبية|Local preview with sample images and data|پێشبینینی ناوخۆیی بە وێنە و داتای نموونەیی
صور وأسعار توضيحية • تقدر تضيف وتعدل عقاراتك من حسابي|Sample photos and prices. Manage your listings from My account.|وێنە و نرخی نموونەیی. ڕیکلامەکانت لە هەژمارەکەم بەڕێوە ببە.
ماكو عقارات ضمن هاي الخيارات. جرّب توسيع نطاق البحث أو غيّر المحافظة.|No properties match. Expand your search or change the governorate.|هیچ خانووبەرەیەک نەدۆزرایەوە. گەڕانەکەت فراوان بکە یان پارێزگا بگۆڕە.
اضغط على الخريطة لتحديد موقع العقار|Tap the map to choose the property location|نەخشەکە دابگرە بۆ دیاریکردنی شوێنی خانووبەرەکە
ينعرض الإعلان أو التعديل بعد موافقة الأدمن.|The listing or change appears after admin approval.|ڕیکلام یان گۆڕانکاری دوای پەسەندی بەڕێوەبەر دەردەکەوێت.
إعادة الإرسال|Resend|دووبارە ناردن
طلب حذف الحساب|Request account deletion|داوای سڕینەوەی هەژمار
`.trim().split('\n').map(line => {
    const [ar, en, ckb] = line.split('|').map(text => text.replace(' ‖ ', ' | '));
    return [ar, {en, ckb}];
  }));

  function translation(value, locale) {
    if (locale !== 'en' && locale !== 'ckb') return value;
    const key = value.trim();
    const row = labels.get(key);
    if (row) return value.replace(key, row[locale]);
    const propertyCount = key.match(/^([٠-٩0-9]+) عقار$/);
    if (propertyCount) return value.replace(key, propertyCount[1] + (locale === 'en' ? ' properties' : ' خانووبەرە'));
    return value;
  }
  window.siteTranslation = translation;

  const select = document.querySelector('#site-language');
  if (!select) return;
  const key = 'site-language:' + location.pathname.replace(/\/index\.html$/, '/');
  try { select.value = localStorage.getItem(key) || 'ar'; } catch {}
  if (!select.value) select.value = 'ar';
  const locale = select.value;
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'en' ? 'ltr' : 'rtl';
  select.addEventListener('change', () => {
    try { localStorage.setItem(key, select.value); } catch { select.value = locale; return; }
    location.reload();
  });
  if (locale === 'ar') return;

  const attributes = ['aria-label', 'placeholder', 'title', 'alt'];
  const ignored = 'script,style,code,textarea,[data-untranslated],[contenteditable]';
  function localizeText(node) {
    const parent = node.parentElement;
    if (!parent || parent.closest(ignored)) return;
    const localized = translation(node.nodeValue, locale);
    if (localized === node.nodeValue) return;
    if (parent.matches('option') && !parent.hasAttribute('value')) parent.value = parent.text;
    node.nodeValue = localized;
  }
  function localize(root) {
    if (root.nodeType === Node.TEXT_NODE) return localizeText(root);
    if (root.nodeType !== Node.ELEMENT_NODE || root.closest(ignored)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) localizeText(node);
    for (const element of [root, ...root.querySelectorAll('[aria-label],[placeholder],[title],[alt]')]) {
      for (const attr of attributes) {
        const value = element.getAttribute(attr);
        if (value === null) continue;
        const localized = translation(value, locale);
        if (localized !== value) element.setAttribute(attr, localized);
      }
    }
  }
  localize(document.head.querySelector('title'));
  localize(document.body);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type !== 'childList') localize(record.target);
      else for (const node of record.addedNodes) localize(node);
    }
  }).observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:attributes});
})();
