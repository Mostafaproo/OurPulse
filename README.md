# OurPulse 🧍‍♂️🧍‍♀️🧍

بوت Slack بيعمل **الـ daily standup** لتيمات Our Education (Testing و Frontend و Backend)، بدل ما كل واحد يكتب الـ status بإيده في الـ channel كل يوم.

> **الشرح الكامل لكل خطوة:** `D:\Demos\NodeJs-Course\projects\ourpulse\`

## الحالة

| الخطوة | الحالة |
|---|---|
| 1. Slack App وأول بوت | ✅ |
| 2. التيمات، والفورم، و MongoDB، والنشر في channel التيم | ✅ |
| 3. المواعيد والتذكير (من الأحد للخميس 10:00، وتذكير تاني بعد ساعة) | ✅ |
| 4. الملخص (الساعة 12:00، والطوابير في thread) | ✅ |
| 5. الإعدادات من Slack | 🔜 |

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

6. في Slack: اعمل channel لكل تيم، وجوه كل واحدة اكتب `/invite @OurPulse` وبعدين `/ourpulse link backend` (أو `frontend` أو `testing`)
7. أي حد يكتب `/ourpulse` ويكتب الطابور بتاعه

## أوامر Slack

| الأمر | بيعمل إيه |
|---|---|
| `/ourpulse` | يكتب الطابور بتاع النهارده (أو يعدّله) |
| `/ourpulse join` | ينضم لتيم تاني |
| `/ourpulse teams` | التيمات والـ channels، ومواعيد التذكير والملخص، والأعضاء |
| `/ourpulse link <team>` | **للأدمن:** يربط الـ channel الحالية بتيم |
| `/ourpulse remind <team>` | **للأدمن:** يفكّر اللي لسه مكتبش دلوقتي |
| `/ourpulse report <team>` | **للأدمن:** ينشر ملخص النهارده دلوقتي (أو يحدّثه) |
| `/ourpulse whoami` و `/ourpulse help` | بياناتك، والمساعدة |

## أوامر المشروع

| الأمر | بيعمل إيه |
|---|---|
| `npm run dev` | يشغّل البوت، ويعيد تشغيله مع كل حفظ |
| `npm start` | يشغّله من غير watch |
| `npm run seed` | يعمل التيمات التلاتة لو مش موجودة، ويحط الإعدادات الافتراضية (التذكير والملخص) للتيمات القديمة. آمن تشغّله أكتر من مرة |
| `node --env-file=.env scripts/set-team.js <team> field=value ...` | يغيّر أي إعداد في تيم (لحد الخطوة 5). مثال: `frontend report.time=12:30 report.style=byQuestion`. الحقول المسموحة بتتطبع لو كتبت حاجة غلط |
| `node --env-file=.env scripts/set-schedule.js <team> <HH:mm> [followUp]` | يغيّر ميعاد تذكير تيم بس (من الخطوة 3). مثال: `testing 15:30 2` |
| `node --env-file=.env scripts/reset-today.js <team>` | **للتجربة بس:** يمسح طوابير وتذكيرات وملخص النهارده للتيم، عشان تجرّب من الأول |
| `npm test` | 78 اختبار (محتاج MongoDB شغالة، وبيستخدم databases مؤقتة بتتمسح في الآخر) |

## الـ Structure (نفس Sara7a)

```
OurPulse/
  index.js                          ← ينشئ الـ app، و await bootstrap(app)، و app.start()، والمنبّه
  scripts/                          ← seed و set-team و set-schedule و reset-today
  slack/manifest.yml                ← إعدادات الـ Slack App
  test/                             ← node:test
  src/
    app.controller.js               ← bootstrap: الـ database + الـ routes + الـ global error handler
    config/                         ← env.js و db.js و defaults.js
    Database/Models/                ← team و standup و reminder و report
    Middlewares/                    ← admin.middleware.js (adminOnly)
    Modules/
      OurPulse/                       ← route + controller (help و whoami)
      Teams/                        ← route + controller + service
      Standup/                      ← route + controller + service + views (الفورم والحفظ)
      Reminders/                    ← route + controller + service + views + schedule
      Reports/                      ← route + controller + service + views + schedule (النشر والملخص)
    Utils/                          ← day و slackText و slackRouter (Router زي Express) و slackUsers و scheduler (المنبّه)
```

الشرح الكامل ورحلة كل أمر في الملفات: `D:\Demos\NodeJs-Course\projects\ourpulse\structure.md`
