# OurPulse 🧍‍♂️🧍‍♀️🧍

بوت Slack بيعمل **الـ daily standup** لتيمات Our Education (Testing و Frontend و Backend)، بدل ما كل واحد يكتب الـ status بإيده في الـ channel كل يوم.


## الحالة

| الخطوة | الحالة |
|---|---|
| 1. Slack App وأول بوت | ✅ |
| 2. التيمات، والفورم، و MongoDB، والنشر في channel التيم | ✅ |
| 3. المواعيد والتذكير (من الأحد للخميس 10:00، وتذكير تاني بعد ساعة) | ✅ |
| 4. الملخص (الساعة 12:00، والطوابير في thread) | ✅ |
| 5. الإعدادات من Slack (تبويب Home، والأدمن و lead كل تيم) | ✅ |
| 6. التاريخ والتقارير | 🔜 |

## التشغيل لأول مرة

1. **اعمل الـ App:** افتح [api.slack.com/apps](https://api.slack.com/apps) ← **Create New App** ← **From a manifest** ← اختار الـ workspace ← تاب **YAML** ← الصق محتوى [`slack/manifest.yml`](slack/manifest.yml) ← **Create**
2. **الـ App-level token:** في **Basic Information** ← **App-Level Tokens** ← **Generate Token and Scopes** ← اختار scope `connections:write` ← انسخ الـ token اللي بيبدأ بـ `xapp-`
3. **التسطيب:** **Install App** ← **Install to Workspace** ← انسخ **Bot User OAuth Token** اللي بيبدأ بـ `xoxb-`
4. **حط الاتنين في `.env`** (افتحه من VS Code مش من PowerShell). ولو MongoDB مش على `127.0.0.1:27017`، ضيف `MONGODB_URI`
5. شغّل:

```powershell
npm install
npm run seed
npm run dev
```

6. في Slack: اعمل channel لكل تيم، وجوه كل واحدة اكتب `/invite @OurPulse` وبعدين `/ourpulse link backend` (أو `frontend` أو `testing`)، أو اختار الـ channel من **Settings** في تبويب Home
7. أي حد يكتب `/ourpulse` ويكتب الحالة بتاعه
8. الإعدادات (المواعيد، والأسئلة، والأعضاء، والـ leads، وتيمات جديدة): **Apps ← OurPulse ← تبويب Home**، أو `/ourpulse settings`

> **الأيقونة:** Slack مش بياخدها من الـ manifest، بتترفع بإيدك: **Basic Information** ← **Display Information** ← **App icon** ← ارفع [`slack/icon.png`](slack/icon.png) ← **Save Changes**. (المصدر [`slack/icon.svg`](slack/icon.svg) لو حبيت تعدّل فيها.)

> **لو الـ App معمول قبل الخطوة 5:** حدّث الـ manifest (**App Manifest** ← الصق `slack/manifest.yml` ← **Save**، ولو Slack طلب **Reinstall** اعمله)، عشان تبويب Home و event `app_home_opened` يشتغلوا.

## أوامر Slack

| الأمر | بيعمل إيه |
|---|---|
| `/ourpulse` | يكتب الحالة بتاع النهارده (أو يعدّله) |
| `/ourpulse join` | ينضم لتيم تاني |
| `/ourpulse teams` | التيمات والـ channels، ومواعيد التذكير والملخص، والأعضاء |
| `/ourpulse settings` | لينك لتبويب Home: تيماتك، وإدارة التيمات |
| `/ourpulse link <team>` | **للأدمن و lead التيم:** يربط الـ channel الحالية بتيم |
| `/ourpulse remind <team>` | **للأدمن و lead التيم:** يفكّر اللي لسه مكتبش دلوقتي |
| `/ourpulse report <team>` | **للأدمن و lead التيم:** ينشر ملخص النهارده دلوقتي (أو يحدّثه) |

**مين يعمل إيه في تبويب Home:** أي حد يكتب طابوره وينضم لتيم. **lead التيم** يغيّر إعدادات تيمه وأسئلته وأعضاءه. **أدمن الـ workspace** يعمل كل ده لأي تيم، ويحدد الـ leads، ويعمل تيمات جديدة ويمسحها.
| `/ourpulse whoami` و `/ourpulse help` | بياناتك، والمساعدة |

## أوامر المشروع

| الأمر | بيعمل إيه |
|---|---|
| `npm run dev` | يشغّل البوت، ويعيد تشغيله مع كل حفظ |
| `npm start` | يشغّله من غير watch |
| `npm run seed` | يعمل التيمات التلاتة لو مش موجودة، ويحط الإعدادات الافتراضية (التذكير والملخص والـ leads) للتيمات القديمة. آمن تشغّله أكتر من مرة |
| `node --env-file=.env scripts/set-team.js <team> field=value ...` | يغيّر أي إعداد في تيم من الترمينال (من الخطوة 5 الأسهل تبويب Home). مثال: `frontend report.time=12:30 report.style=byQuestion`. الحقول المسموحة بتتطبع لو كتبت حاجة غلط |
| `node --env-file=.env scripts/set-schedule.js <team> <HH:mm> [followUp]` | يغيّر ميعاد تذكير تيم بس (من الخطوة 3). مثال: `testing 15:30 2` |
| `node --env-file=.env scripts/reset-today.js <team>` | **للتجربة بس:** يمسح طوابير وتذكيرات وملخص النهارده للتيم، عشان تجرّب من الأول |
| `npm test` | 111 اختبار (محتاج MongoDB شغالة، وبيستخدم databases مؤقتة بتتمسح في الآخر) |