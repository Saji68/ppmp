/* ============================================================================
 *  دادهٔ نمونه برای آزمودن سامانه
 *      npm run db:seed
 *  ادمین پیش‌فرض، ساختار سازمانی، ۱۵ کارمند، روابط، دو دوره ارزیابی،
 *  تخصیص‌ها، نظرهای واقع‌نما و چند تصمیم کالیبراسیون می‌سازد.
 * ==========================================================================*/

import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { getNodeDatabase } from '../src/db';

const { db, pool } = getNodeDatabase();
import {
  adminUsers,
  calibrationDecisions,
  cycleParticipants,
  employees,
  evaluationCycles,
  evaluationLinks,
  orgUnits,
  questionOptions,
  questions,
  relationships,
  tags,
} from '../src/db/schema';
import { normText } from '../src/lib/analytics/text';
import { hashPassword, randomToken } from '../src/lib/crypto';
import { createDefaultQuestions, generateAssignments } from '../src/lib/cycles';
import { submitEvaluation } from '../src/lib/evaluations';
import { TAGS } from '../src/lib/analytics/compute';
import { jalaliStringToDate } from '../src/lib/analytics/jalali';

const UNITS = ['فناوری اطلاعات', 'توسعه محصول', 'مالی و اداری', 'عملیات مشتریان', 'بازاریابی'];

interface SeedPerson {
  name: string;
  code: string;
  unit: string;
  position: string;
  manager?: string;
  stakeholders?: string[];
}

const PEOPLE: SeedPerson[] = [
  { name: 'علیرضا بهارلو', code: '10001', unit: 'فناوری اطلاعات', position: 'مدیر فناوری اطلاعات' },
  { name: 'مریم کاظمی', code: '10002', unit: 'مالی و اداری', position: 'مدیر مالی' },
  { name: 'سعید نوروزی', code: '10003', unit: 'عملیات مشتریان', position: 'مدیر عملیات' },

  { name: 'حسین رفیعی', code: '10101', unit: 'فناوری اطلاعات', position: 'کارشناس ارشد زیرساخت',
    manager: 'علیرضا بهارلو', stakeholders: ['محمد احمدی', 'علی رضایی', 'سعید نوروزی'] },
  { name: 'محمد احمدی', code: '10102', unit: 'توسعه محصول', position: 'کارشناس توسعه نرم‌افزار',
    manager: 'علیرضا بهارلو', stakeholders: ['حسین رفیعی', 'زهرا موسوی'] },
  { name: 'علی رضایی', code: '10103', unit: 'توسعه محصول', position: 'کارشناس تحلیل سیستم',
    manager: 'علیرضا بهارلو', stakeholders: ['محمد احمدی', 'نگار شریفی', 'مریم کاظمی'] },
  { name: 'زهرا موسوی', code: '10104', unit: 'توسعه محصول', position: 'کارشناس تضمین کیفیت',
    manager: 'علیرضا بهارلو', stakeholders: ['محمد احمدی', 'علی رضایی'] },
  { name: 'نگار شریفی', code: '10105', unit: 'بازاریابی', position: 'کارشناس بازاریابی محتوا',
    manager: 'مریم کاظمی', stakeholders: ['امیر قاسمی', 'علی رضایی'] },
  { name: 'امیر قاسمی', code: '10106', unit: 'بازاریابی', position: 'کارشناس تبلیغات',
    manager: 'مریم کاظمی', stakeholders: ['نگار شریفی', 'فاطمه کریمی'] },
  { name: 'فاطمه کریمی', code: '10107', unit: 'مالی و اداری', position: 'کارشناس حسابداری',
    manager: 'مریم کاظمی', stakeholders: ['رضا دهقان', 'امیر قاسمی', 'سعید نوروزی'] },
  { name: 'رضا دهقان', code: '10108', unit: 'مالی و اداری', position: 'کارشناس خزانه‌داری',
    manager: 'مریم کاظمی', stakeholders: ['فاطمه کریمی', 'سمیرا اکبری'] },
  { name: 'سمیرا اکبری', code: '10109', unit: 'عملیات مشتریان', position: 'کارشناس پشتیبانی',
    manager: 'سعید نوروزی', stakeholders: ['پویا صادقی', 'رضا دهقان'] },
  { name: 'پویا صادقی', code: '10110', unit: 'عملیات مشتریان', position: 'کارشناس ارشد پشتیبانی',
    manager: 'سعید نوروزی', stakeholders: ['سمیرا اکبری', 'الهام نجفی', 'حسین رفیعی'] },
  { name: 'الهام نجفی', code: '10111', unit: 'عملیات مشتریان', position: 'کارشناس آموزش',
    manager: 'سعید نوروزی', stakeholders: ['پویا صادقی', 'بهنام یوسفی'] },
  { name: 'بهنام یوسفی', code: '10112', unit: 'فناوری اطلاعات', position: 'کارشناس شبکه',
    manager: 'علیرضا بهارلو', stakeholders: ['حسین رفیعی', 'الهام نجفی'] },
];

/** سطح انتخابی هر ارزیاب برای هر فرد + متن نظر (برای ساختن الگوهای قابل تحلیل) */
interface Vote {
  target: string;
  evaluator: string;
  level: number; // شمارهٔ سطح در مقیاس همان نقش
  strength?: string;
  improve?: string;
}

const VOTES: Vote[] = [
  /* حسین رفیعی — اتفاق‌نظر بالا (تگ «نمرهٔ بالای مشکوک») */
  { target: 'حسین رفیعی', evaluator: 'علیرضا بهارلو', level: 5,
    strength: 'تسلط فنی بسیار خوب روی زیرساخت و پیگیری مستمر تا حل کامل مسئله.',
    improve: 'مستندسازی تغییرات زیرساخت را زودتر انجام دهد.' },
  { target: 'حسین رفیعی', evaluator: 'محمد احمدی', level: 4,
    strength: 'همیشه به موقع پاسخ می‌دهد و در بحران‌ها قابل اتکا است.' },
  { target: 'حسین رفیعی', evaluator: 'علی رضایی', level: 4,
    strength: 'دانش فنی خوب و برخورد حرفه‌ای در جلسات مشترک.' },
  { target: 'حسین رفیعی', evaluator: 'سعید نوروزی', level: 4,
    strength: 'همکاری سازنده با تیم پشتیبانی و پاسخ سریع به درخواست‌ها.' },

  /* محمد احمدی — اختلاف نظر مدیر و ذی‌نفعان (تگ «اختلاف نظر») */
  { target: 'محمد احمدی', evaluator: 'علیرضا بهارلو', level: 5,
    strength: 'کیفیت بالای کد و تحویل به موقع نسخه‌ها.' },
  { target: 'محمد احمدی', evaluator: 'حسین رفیعی', level: 1,
    strength: 'در حوزهٔ خودش دقیق است.',
    improve: 'هماهنگی پیش از تغییرات زیرساختی کافی نبود و باعث تأخیر شد.' },
  { target: 'محمد احمدی', evaluator: 'زهرا موسوی', level: 2,
    improve: 'گزارش تغییرات برای تیم تست دیر ارسال می‌شود و نیاز به بهبود دارد.' },

  /* علی رضایی — تناقض متن و نمره */
  { target: 'علی رضایی', evaluator: 'علیرضا بهارلو', level: 4,
    strength: 'تحلیل‌های دقیق و مستند.' },
  { target: 'علی رضایی', evaluator: 'محمد احمدی', level: 4,
    improve: 'پیگیری نمی‌کند و چند بار تحویل نداد؛ هماهنگی ضعیف بود و باعث دوباره‌کاری شد.' },
  { target: 'علی رضایی', evaluator: 'نگار شریفی', level: 3,
    strength: 'در جلسات مشترک منظم و آماده است.' },
  { target: 'علی رضایی', evaluator: 'مریم کاظمی', level: 3,
    strength: 'مستندات مالی پروژه را دقیق تحویل داد.' },

  /* زهرا موسوی — طبیعی */
  { target: 'زهرا موسوی', evaluator: 'علیرضا بهارلو', level: 3,
    strength: 'پوشش تست مناسب و گزارش‌های شفاف.' },
  { target: 'زهرا موسوی', evaluator: 'محمد احمدی', level: 3,
    strength: 'ایرادها را دقیق و قابل بازتولید گزارش می‌کند.' },
  { target: 'زهرا موسوی', evaluator: 'علی رضایی', level: 2,
    improve: 'در دوره‌های شلوغ، زمان‌بندی تست شفاف نیست.' },

  /* نگار شریفی — نمرهٔ پایین در همهٔ ارزیاب‌ها */
  { target: 'نگار شریفی', evaluator: 'مریم کاظمی', level: 2,
    improve: 'برنامهٔ محتوایی فصل با تأخیر آماده شد و نیاز به ارتقا دارد.' },
  { target: 'نگار شریفی', evaluator: 'امیر قاسمی', level: 1,
    improve: 'هماهنگی برای کمپین‌ها دیر انجام می‌شود و پیگیری کافی نبود.' },
  { target: 'نگار شریفی', evaluator: 'علی رضایی', level: 2,
    improve: 'پاسخ به درخواست‌های تیم محصول کند بود.' },

  /* امیر قاسمی */
  { target: 'امیر قاسمی', evaluator: 'مریم کاظمی', level: 4,
    strength: 'کنترل هزینهٔ کمپین‌ها و گزارش‌دهی منظم.' },
  { target: 'امیر قاسمی', evaluator: 'نگار شریفی', level: 3,
    strength: 'همکاری خوب در تولید محتوای کمپین.' },
  { target: 'امیر قاسمی', evaluator: 'فاطمه کریمی', level: 3,
    strength: 'اسناد هزینه را مرتب و به موقع تحویل می‌دهد.' },

  /* فاطمه کریمی */
  { target: 'فاطمه کریمی', evaluator: 'مریم کاظمی', level: 4,
    strength: 'دقت بالا در بستن حساب‌های ماهانه.' },
  { target: 'فاطمه کریمی', evaluator: 'رضا دهقان', level: 3,
    strength: 'هماهنگی خوب در تسویه‌های بین‌واحدی.' },
  { target: 'فاطمه کریمی', evaluator: 'امیر قاسمی', level: 4,
    strength: 'پاسخگویی سریع به سوال‌های مالی کمپین.' },
  { target: 'فاطمه کریمی', evaluator: 'سعید نوروزی', level: 3 },

  /* رضا دهقان — فقط یک نظر (تگ «داده ناکافی») */
  { target: 'رضا دهقان', evaluator: 'مریم کاظمی', level: 3,
    strength: 'مدیریت جریان نقدی بدون خطا در این دوره.' },

  /* سمیرا اکبری */
  { target: 'سمیرا اکبری', evaluator: 'سعید نوروزی', level: 3,
    strength: 'رعایت زمان پاسخ‌گویی به مشتریان.' },
  { target: 'سمیرا اکبری', evaluator: 'پویا صادقی', level: 3,
    strength: 'روحیه همکاری خوب در شیفت‌های شلوغ.' },
  { target: 'سمیرا اکبری', evaluator: 'رضا دهقان', level: 2,
    improve: 'ارسال گزارش‌های مالی شکایات گاهی دیر انجام می‌شود.' },

  /* پویا صادقی */
  { target: 'پویا صادقی', evaluator: 'سعید نوروزی', level: 4,
    strength: 'رهبری عملی تیم پشتیبانی در نبود مدیر.' },
  { target: 'پویا صادقی', evaluator: 'سمیرا اکبری', level: 4,
    strength: 'آموزش صبورانهٔ همکاران تازه‌وارد.' },
  { target: 'پویا صادقی', evaluator: 'الهام نجفی', level: 3,
    strength: 'محتوای آموزشی را دقیق بازبینی می‌کند.' },
  { target: 'پویا صادقی', evaluator: 'حسین رفیعی', level: 3,
    strength: 'گزارش خطاها را فنی و دقیق منتقل می‌کند.' },

  /* الهام نجفی */
  { target: 'الهام نجفی', evaluator: 'سعید نوروزی', level: 3,
    strength: 'برگزاری منظم دوره‌های آموزشی.' },
  { target: 'الهام نجفی', evaluator: 'پویا صادقی', level: 3,
    strength: 'محتوای آموزشی کاربردی و به‌روز.' },

  /* بهنام یوسفی — بدون نظر می‌ماند تا تگ «بدون نظر» را ببینیم */
];

/** سطح مقیاس هر نقش به گزینهٔ متناظر */
function levelToOption(
  opts: { id: string; level: number | null; excluded: boolean }[],
  level: number,
) {
  const clean = opts.filter((o) => !o.excluded && o.level !== null);
  const max = Math.max(...clean.map((o) => o.level as number));
  const wanted = Math.min(Math.max(level, 1), max);
  return clean.find((o) => o.level === wanted) || clean[0];
}

async function main() {
  console.log('▶ ساخت دادهٔ نمونه …');

  /* ---------------------------------------------------------- ادمین ---- */
  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin@12345';
  const [existingAdmin] = await db.select().from(adminUsers).where(eq(adminUsers.username, username));
  if (!existingAdmin) {
    await db.insert(adminUsers).values({
      username,
      name: process.env.ADMIN_NAME || 'مدیر سامانه',
      email: process.env.ADMIN_EMAIL || null,
      passwordHash: await hashPassword(password),
      role: 'ADMIN',
    });
    console.log(`  • کاربر ادمین ساخته شد: ${username} / ${password}`);
  } else {
    console.log('  • کاربر ادمین از قبل وجود دارد.');
  }

  /* ------------------------------------------------------ تگ‌های پایه ---- */
  await db
    .insert(tags)
    .values([
      { name: TAGS.HIGH, kind: 'AUTO', color: 'hi' },
      { name: TAGS.LOW, kind: 'AUTO', color: 'lo' },
      { name: TAGS.DIFF, kind: 'AUTO', color: 'diff' },
      { name: TAGS.CONFLICT, kind: 'AUTO', color: 'conf' },
      { name: 'نیازمند گفت‌وگوی مدیر', kind: 'MANUAL', color: 'diff' },
      { name: 'کاندید ارتقا', kind: 'MANUAL', color: 'ok' },
    ])
    .onConflictDoNothing();

  /* ------------------------------------------------- واحدها و کارکنان ---- */
  const unitId = new Map<string, string>();
  for (const name of UNITS) {
    const [row] = await db
      .insert(orgUnits)
      .values({ name })
      .onConflictDoNothing()
      .returning({ id: orgUnits.id });
    if (row) unitId.set(name, row.id);
    else {
      const [found] = await db.select().from(orgUnits).where(eq(orgUnits.name, name));
      unitId.set(name, found.id);
    }
  }

  const empId = new Map<string, string>();
  for (const p of PEOPLE) {
    const [existing] = await db.select().from(employees).where(eq(employees.personnelCode, p.code));
    if (existing) {
      empId.set(p.name, existing.id);
      continue;
    }
    const [row] = await db
      .insert(employees)
      .values({
        fullName: p.name,
        normalizedName: normText(p.name),
        personnelCode: p.code,
        position: p.position,
        orgUnitId: unitId.get(p.unit) ?? null,
        active: true,
      })
      .returning({ id: employees.id });
    empId.set(p.name, row.id);
  }
  console.log(`  • ${PEOPLE.length} کارمند در ${UNITS.length} واحد سازمانی`);

  /* ------------------------------------------------------------ روابط ---- */
  let relCount = 0;
  for (const p of PEOPLE) {
    const targetId = empId.get(p.name)!;
    if (p.manager) {
      await db
        .insert(relationships)
        .values({ evaluatorId: empId.get(p.manager)!, targetId, type: 'MANAGER', order: 0 })
        .onConflictDoNothing();
      relCount++;
    }
    (p.stakeholders || []).forEach(() => relCount++);
    for (const [i, s] of (p.stakeholders || []).entries()) {
      await db
        .insert(relationships)
        .values({ evaluatorId: empId.get(s)!, targetId, type: 'STAKEHOLDER', order: i + 1 })
        .onConflictDoNothing();
    }
  }
  console.log(`  • ${relCount} رابطهٔ ارزیابی`);

  /* ---------------------------------------------------------- دوره‌ها ---- */
  async function makeCycle(opts: {
    title: string;
    code: string;
    year: number;
    from: string;
    to: string;
    status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
  }) {
    const [existing] = await db
      .select()
      .from(evaluationCycles)
      .where(eq(evaluationCycles.code, opts.code));
    if (existing) return existing.id;

    const [cycle] = await db
      .insert(evaluationCycles)
      .values({
        title: opts.title,
        code: opts.code,
        description: 'ارزیابی تجربه همکاری — مدیران و ذی‌نفعان',
        jalaliYear: opts.year,
        startDate: jalaliStringToDate(opts.from) as Date,
        endDate: jalaliStringToDate(opts.to) as Date,
        deadline: jalaliStringToDate(opts.to) as Date,
        status: opts.status,
        anonymity: 'ANONYMOUS',
        publicLinkEnabled: true,
      })
      .returning({ id: evaluationCycles.id });

    await createDefaultQuestions(cycle.id);
    await db
      .insert(cycleParticipants)
      .values(PEOPLE.map((p) => ({ cycleId: cycle.id, employeeId: empId.get(p.name)! })))
      .onConflictDoNothing();
    const gen = await generateAssignments(cycle.id);
    console.log(`  • دوره «${opts.title}» با ${gen.total} تخصیص`);
    return cycle.id;
  }

  const springId = await makeCycle({
    title: 'بهار ۱۴۰۵', code: 'spring-1405', year: 1405,
    from: '1405/01/01', to: '1405/03/31', status: 'CLOSED',
  });
  const summerId = await makeCycle({
    title: 'تابستان ۱۴۰۵', code: 'summer-1405', year: 1405,
    from: '1405/04/01', to: '1405/06/31', status: 'ACTIVE',
  });

  /* ------------------------------------------------------- ثبت نظرها ---- */
  async function optionsFor(cycleId: string) {
    const qs = await db.select().from(questions).where(eq(questions.cycleId, cycleId));
    const opts = await db.select().from(questionOptions);
    const scaleQ = new Map<string, { id: string; options: typeof opts }>();
    qs.filter((q) => q.isPrimaryScore).forEach((q) =>
      scaleQ.set(q.appliesTo || 'ALL', { id: q.id, options: opts.filter((o) => o.questionId === q.id) }),
    );
    const textQs = qs.filter((q) => q.type === 'TEXT').sort((a, b) => a.order - b.order);
    return { scaleQ, textQs };
  }

  async function seedVotes(cycleId: string, votes: Vote[], shift = 0) {
    const { scaleQ, textQs } = await optionsFor(cycleId);
    let n = 0;
    for (const v of votes) {
      const evaluatorId = empId.get(v.evaluator);
      const targetId = empId.get(v.target);
      if (!evaluatorId || !targetId) continue;
      const isManager = PEOPLE.find((p) => p.name === v.target)?.manager === v.evaluator;
      const type = isManager ? 'MANAGER' : 'STAKEHOLDER';
      const q = scaleQ.get(type);
      if (!q) continue;
      const level = Math.max(1, v.level + shift);
      const opt = levelToOption(q.options, level);

      const answers: { questionId: string; optionId?: string; valueText?: string }[] = [
        { questionId: q.id, optionId: opt.id },
      ];
      if (v.strength && textQs[0]) answers.push({ questionId: textQs[0].id, valueText: v.strength });
      if (v.improve && textQs[1]) answers.push({ questionId: textQs[1].id, valueText: v.improve });

      try {
        await submitEvaluation({
          cycleId,
          evaluatorId,
          targetId,
          type,
          answers,
          source: 'FORM',
          submittedAt: new Date(Date.now() - Math.floor(Math.random() * 20) * 86400_000),
        });
        n++;
      } catch (e) {
        if (!(e as Error).message.includes('قبلاً')) throw e;
      }
    }
    return n;
  }

  const nSummer = await seedVotes(summerId, VOTES);
  console.log(`  • ${nSummer} نظر در دورهٔ تابستان ۱۴۰۵`);

  /* دورهٔ قبلی: همان نظرها با یک سطح پایین‌تر، تا مقایسهٔ دوره‌ها معنا پیدا کند */
  const nSpring = await seedVotes(springId, VOTES.filter((_, i) => i % 4 !== 0), -1);
  console.log(`  • ${nSpring} نظر در دورهٔ بهار ۱۴۰۵`);

  /* ------------------------------------------------ تصمیم کالیبراسیون ---- */
  const decisions: { name: string; status: 'APPROVED_MANAGER' | 'APPROVED_CALIBRATION' | 'CHANGED'; score?: number }[] = [
    { name: 'حسین رفیعی', status: 'CHANGED', score: 78 },
    { name: 'زهرا موسوی', status: 'APPROVED_MANAGER' },
    { name: 'پویا صادقی', status: 'APPROVED_CALIBRATION' },
  ];
  for (const d of decisions) {
    await db
      .insert(calibrationDecisions)
      .values({
        cycleId: summerId,
        employeeId: empId.get(d.name)!,
        status: d.status,
        approvedScore: d.score ?? null,
        decidedAt: new Date(),
        note: d.status === 'CHANGED' ? 'تعدیل‌شده در جلسهٔ کالیبراسیون مدیران' : null,
      })
      .onConflictDoNothing();
  }

  /* --------------------------------------------------- لینک‌های ارزیابی -- */
  const [publicLink] = await db
    .insert(evaluationLinks)
    .values({
      cycleId: summerId,
      type: 'PUBLIC',
      token: randomToken(18),
      label: 'لینک عمومی ثبت ارزیابی — تابستان ۱۴۰۵',
    })
    .returning({ token: evaluationLinks.token });

  for (const name of ['علیرضا بهارلو', 'مریم کاظمی', 'سعید نوروزی']) {
    await db.insert(evaluationLinks).values({
      cycleId: summerId,
      type: 'PERSONAL',
      token: randomToken(18),
      label: `لینک اختصاصی ${name}`,
      evaluatorId: empId.get(name)!,
    });
  }

  console.log('');
  console.log('✅ دادهٔ نمونه ساخته شد.');
  console.log(`   ورود ادمین:  ${username} / ${password}`);
  console.log(`   لینک عمومی:  /evaluate/${publicLink.token}`);
  await pool.end();
}

main().catch(async (err) => {
  console.error('❌ خطا در ساخت دادهٔ نمونه:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
