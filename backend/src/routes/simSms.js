import { Router } from 'express';
import { Referral, REPORT_CATEGORIES, Service, SimSms, User } from '../models/index.js';
import { recordLatestContactReply } from '../services/alertService.js';
import { createReferral, withdrawReferral } from '../services/referralService.js';
import { createReport } from '../services/reportService.js';
import { hashPhone, normalizePhone } from '../utils/crypto.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

const MENU_TEXT = {
  en: {
    main: [
      'Reply with a number:',
      '1. Get help',
      '2. Find a center',
      '3. Stop sharing / withdraw consent',
      '4. Make an anonymous report',
      '(Reply AM for Amharic)',
    ].join('\n'),
    helpIntro:
      'Support is available at your pace. Reply 1 to browse centers and request an anonymous referral, or 0 for the main menu.',
    noCenters: 'No centers are listed right now. Reply 0 for the main menu.',
    centerPrompt: 'Reply with a center number to request an anonymous SMS referral, or 0 for menu:',
    centerNeedAccount:
      'To create a linked referral, please register in the app first. Reply 0 for the main menu.',
    withdrawNone: 'No active referral sharing was found for this number. Reply 0 for the main menu.',
    withdrawPrompt: (code) =>
      `Reply 1 to stop sharing and revoke consent for ${code}, or 0 to cancel.`,
    withdrawDone: (code) =>
      `Sharing stopped and consent revoked for ${code}.`,
    reportPrompt: [
      'Choose a report category (anonymous):',
      '1. Physical',
      '2. Sexual',
      '3. Emotional',
      '4. Economic',
      '5. Online',
      '6. Other',
      '0. Back',
    ].join('\n'),
    referralCreated: (name, code) =>
      `Anonymous referral created for ${name}. Case code: ${code}.`,
    reportCreated: (code) =>
      `Anonymous report saved. Your case code is ${code}.`,
  },
  am: {
    main: [
      'በቁጥር ይመልሱ:',
      '1. እርዳታ ለማግኘት',
      '2. ማዕከል ለመፈለግ',
      '3. ማጋራትን ለማቆም / ፈቃድ ለመሰረዝ',
      '4. ስም-አልባ ሪፖርት ለማድረግ',
      '(ለእንግሊዝኛ EN ይላኩ)',
    ].join('\n'),
    helpIntro:
      'በሚመችሽ ፍጥነት ድጋፍ ማግኘት ትችያለሽ። ማዕከላትን ለማየት 1 ይላኩ ወይም ወደ ዋናው ዝርዝር 0 ይላኩ።',
    noCenters: 'በአሁኑ ጊዜ የተመዘገበ ማዕከል የለም። ወደ ዋናው ዝርዝር 0 ይላኩ።',
    centerPrompt: 'ስም-አልባ የኤስኤምኤስ ሪፈራል ለመጠየቅ የማዕከሉን ቁጥር ይላኩ ወይም 0 ይላኩ:',
    centerNeedAccount:
      'ሪፈራል ለማገናኘት መጀመሪያ በመተግበሪያው ይመዝገቡ። ወደ ዋናው ዝርዝር 0 ይላኩ።',
    withdrawNone: 'ለዚህ ቁጥር ንቁ ማጋራት አልተገኘም። ወደ ዋናው ዝርዝር 0 ይላኩ።',
    withdrawPrompt: (code) =>
      `ለ ${code} ማጋራትን ለማቆም እና ፈቃድ ለመሰረዝ 1 ይላኩ ወይም ለመሰረዝ 0 ይላኩ።`,
    withdrawDone: (code) =>
      `ለ ${code} ማጋራት ቆሟል እና ፈቃድ ተሰርዟል።`,
    reportPrompt: [
      'የሪፖርት አይነት ይምረጡ (ስም-አልባ):',
      '1. አካላዊ',
      '2. ወሲባዊ',
      '3. ስሜታዊ',
      '4. ኢኮኖሚያዊ',
      '5. የመስመር ላይ',
      '6. ሌላ',
      '0. ተመለስ',
    ].join('\n'),
    referralCreated: (name, code) =>
      `ለ ${name} ስም-አልባ ሪፈራል ተፈጥሯል። የጉዳይ ኮድ: ${code}።`,
    reportCreated: (code) =>
      `ስም-አልባ ሪፖርት ተመዝግቧል። የጉዳይ ኮድ: ${code}።`,
  },
};

function formatCenterList(services, lang) {
  const lines = services.map((service, index) => {
    const label = lang === 'am' && service.nameAm ? service.nameAm : service.name;
    const tag = service.sample ? ' (sample)' : '';
    return `${index + 1}. ${label}${tag}`;
  });
  return `${MENU_TEXT[lang].centerPrompt}\n${lines.join('\n')}`;
}

async function listSampleCenters() {
  return Service.find({}).sort({ verified: -1, name: 1 }).limit(4);
}

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const normalizedFrom = normalizePhone(body.from);
    if (!normalizedFrom) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Valid sender phone number is required');
    }

    if (typeof body.text !== 'string') {
      throw new AppError(400, 'VALIDATION_ERROR', 'text must be a string');
    }

    const fromHash = hashPhone(normalizedFrom);
    const trimmed = body.text.trim();
    const lower = trimmed.toLowerCase();

    const [existingSession, user] = await Promise.all([
      SimSms.findOne({ fromHash, direction: 'inbound' }),
      User.findOne({ phoneHash: fromHash }),
    ]);

    let lang = existingSession?.language || (user?.language === 'am' ? 'am' : 'en');
    let menuState = existingSession?.menuState || 'MAIN';
    let replies = [];
    const contactReplied = user ? false : await recordLatestContactReply({ phoneHash: fromHash });

    if (contactReplied) {
      menuState = 'ALERT_REPLY';
      replies = [
        lang === 'am'
          ? 'ምላሽዎ ተመዝግቧል (የሙከራ)።'
          : 'Your reply was recorded (simulation).',
      ];
    } else if (lower === 'am' || lower === 'amharic' || trimmed === 'አማርኛ') {
      lang = 'am';
      menuState = 'MAIN';
      replies = [MENU_TEXT.am.main];
    } else if (lower === 'en' || lower === 'english' || trimmed === 'እንግሊዝኛ') {
      lang = 'en';
      menuState = 'MAIN';
      replies = [MENU_TEXT.en.main];
    } else if (!existingSession || lower === '0' || lower === 'menu' || lower === 'hi' || lower === 'hello') {
      menuState = 'MAIN';
      replies = [MENU_TEXT[lang].main];
    } else if (menuState === 'MAIN') {
      if (trimmed === '1') {
        const verifiedCenters = await Service.find({ verified: true }).limit(2);
        const verifiedNotes = verifiedCenters
          .filter((c) => c.phone)
          .map((c) => `${lang === 'am' && c.nameAm ? c.nameAm : c.name}: ${c.phone}`);
        const helpMsg =
          verifiedNotes.length > 0
            ? `${MENU_TEXT[lang].helpIntro}\n${verifiedNotes.join('\n')}`
            : MENU_TEXT[lang].helpIntro;
        menuState = 'HELP_OPTIONS';
        replies = [helpMsg];
      } else if (trimmed === '2') {
        const centers = await listSampleCenters();
        if (centers.length === 0) {
          menuState = 'MAIN';
          replies = [MENU_TEXT[lang].noCenters];
        } else {
          menuState = 'FIND_CENTER';
          replies = [formatCenterList(centers, lang)];
        }
      } else if (trimmed === '3') {
        if (!user) {
          menuState = 'MAIN';
          replies = [MENU_TEXT[lang].withdrawNone];
        } else {
          const activeReferral = await Referral.findOne({
            userId: user._id,
            status: { $ne: 'withdrawn' },
          }).sort({ createdAt: -1 });
          if (!activeReferral) {
            menuState = 'MAIN';
            replies = [MENU_TEXT[lang].withdrawNone];
          } else {
            menuState = 'WITHDRAW_CONFIRM';
            replies = [MENU_TEXT[lang].withdrawPrompt(activeReferral.caseCode)];
          }
        }
      } else if (trimmed === '4') {
        menuState = 'REPORT_CATEGORY';
        replies = [MENU_TEXT[lang].reportPrompt];
      } else {
        menuState = 'MAIN';
        replies = [MENU_TEXT[lang].main];
      }
    } else if (menuState === 'HELP_OPTIONS') {
      if (trimmed === '1') {
        const centers = await listSampleCenters();
        if (centers.length === 0) {
          menuState = 'MAIN';
          replies = [MENU_TEXT[lang].noCenters];
        } else {
          menuState = 'FIND_CENTER';
          replies = [formatCenterList(centers, lang)];
        }
      } else {
        menuState = 'MAIN';
        replies = [MENU_TEXT[lang].main];
      }
    } else if (menuState === 'FIND_CENTER') {
      const centers = await listSampleCenters();
      const idx = Number.parseInt(trimmed, 10);
      if (Number.isInteger(idx) && idx >= 1 && idx <= centers.length) {
        const chosen = centers[idx - 1];
        if (!user) {
          menuState = 'MAIN';
          replies = [MENU_TEXT[lang].centerNeedAccount, MENU_TEXT[lang].main];
        } else {
          const created = await createReferral({
            userId: user._id,
            serviceId: chosen._id.toString(),
            consent: { shareFields: [], anonymous: true },
            contactChannel: 'sms',
          });
          const label = lang === 'am' && chosen.nameAm ? chosen.nameAm : chosen.name;
          menuState = 'MAIN';
          replies = [
            MENU_TEXT[lang].referralCreated(label, created.caseCode),
            MENU_TEXT[lang].main,
          ];
        }
      } else {
        menuState = 'FIND_CENTER';
        replies = [formatCenterList(centers, lang)];
      }
    } else if (menuState === 'WITHDRAW_CONFIRM') {
      if ((trimmed === '1' || lower === 'yes' || trimmed === 'አዎ') && user) {
        const activeReferral = await Referral.findOne({
          userId: user._id,
          status: { $ne: 'withdrawn' },
        }).sort({ createdAt: -1 });
        if (!activeReferral) {
          menuState = 'MAIN';
          replies = [MENU_TEXT[lang].withdrawNone, MENU_TEXT[lang].main];
        } else {
          await withdrawReferral({
            userId: user._id,
            referralId: activeReferral._id.toString(),
          });
          menuState = 'MAIN';
          replies = [
            MENU_TEXT[lang].withdrawDone(activeReferral.caseCode),
            MENU_TEXT[lang].main,
          ];
        }
      } else {
        menuState = 'MAIN';
        replies = [MENU_TEXT[lang].main];
      }
    } else if (menuState === 'REPORT_CATEGORY') {
      const idx = Number.parseInt(trimmed, 10);
      if (Number.isInteger(idx) && idx >= 1 && idx <= REPORT_CATEGORIES.length) {
        const category = REPORT_CATEGORIES[idx - 1];
        const created = await createReport({
          category,
          contactChannel: 'none',
          userId: null,
        });
        menuState = 'MAIN';
        replies = [MENU_TEXT[lang].reportCreated(created.caseCode), MENU_TEXT[lang].main];
      } else {
        menuState = 'REPORT_CATEGORY';
        replies = [MENU_TEXT[lang].reportPrompt];
      }
    } else {
      menuState = 'MAIN';
      replies = [MENU_TEXT[lang].main];
    }

    if (existingSession) {
      existingSession.menuState = menuState;
      existingSession.language = lang;
      existingSession.text = trimmed;
      existingSession.lastInboundText = '';
      existingSession.lastReplies = replies;
      await existingSession.save();
    } else {
      await SimSms.create({
        direction: 'inbound',
        from: normalizedFrom,
        menuState,
        language: lang,
        text: trimmed,
        lastInboundText: '',
        lastReplies: replies,
        simulated: true,
      });
    }

    res.json({
      replies,
      menuState,
    });
  })
);

export default router;
