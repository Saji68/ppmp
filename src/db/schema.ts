/* ============================================================================
 *  سامانه ارزیابی عملکرد و تجربه همکاری — اسکیمای دیتابیس
 *  Drizzle ORM / PostgreSQL
 *
 *  اصل طراحی: دیتابیس «منبع حقیقت» کل سامانه است. اکسل و Jira فقط ابزار
 *  Import/Export هستند و هیچ عملیات روزمره‌ای به آن‌ها وابسته نیست.
 * ==========================================================================*/

import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/* ------------------------------------------------------------- enum ها ---- */

export const adminRole = pgEnum('admin_role', ['ADMIN', 'VIEWER']);

export const relationType = pgEnum('relation_type', [
  'MANAGER', // مدیر مستقیم
  'STAKEHOLDER', // ذی‌نفع
  'PEER', // همکار هم‌رده
  'SELF', // خودارزیابی
  'OTHER', // سایر
]);

export const cycleStatus = pgEnum('cycle_status', ['DRAFT', 'ACTIVE', 'CLOSED']);
export const anonymityMode = pgEnum('anonymity_mode', ['NAMED', 'ANONYMOUS']);
export const assignmentStatus = pgEnum('assignment_status', ['PENDING', 'COMPLETED', 'EXEMPT']);
export const questionType = pgEnum('question_type', ['SCALE', 'SINGLE_CHOICE', 'TEXT', 'NUMBER']);
export const evaluationSource = pgEnum('evaluation_source', [
  'FORM',
  'JIRA_IMPORT',
  'EXCEL_IMPORT',
  'MANUAL',
]);
export const linkType = pgEnum('link_type', ['PUBLIC', 'PERSONAL']);
export const decisionStatus = pgEnum('decision_status', [
  'NONE',
  'APPROVED_MANAGER',
  'APPROVED_CALIBRATION',
  'CHANGED',
]);
export const tagKind = pgEnum('tag_kind', ['AUTO', 'MANUAL']);

/* -------------------------------------------------------- کاربران ادمین --- */

export const adminUsers = pgTable(
  'admin_users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    username: text('username').notNull(),
    email: text('email'),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: adminRole('role').notNull().default('ADMIN'),
    active: boolean('active').notNull().default(true),
    mustChangePass: boolean('must_change_pass').notNull().default(false),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('admin_users_username_key').on(t.username)],
).enableRLS();

/** نشست سمت سرور — قابل ابطال، برخلاف توکن بی‌حالت */
export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [
    uniqueIndex('admin_sessions_token_key').on(t.tokenHash),
    index('admin_sessions_user_idx').on(t.userId),
    index('admin_sessions_expires_idx').on(t.expiresAt),
  ],
).enableRLS();

/* ------------------------------------------------------- ساختار سازمانی --- */

export const orgUnits = pgTable(
  'org_units',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    parentId: uuid('parent_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('org_units_name_key').on(t.name)],
).enableRLS();

export const employees = pgTable(
  'employees',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fullName: text('full_name').notNull(),
    /** نام نرمال‌شده (بدون نیم‌فاصله، «ي»/«ك» عربی) برای تطبیق در Import */
    normalizedName: text('normalized_name').notNull(),
    personnelCode: text('personnel_code'),
    email: text('email'),
    position: text('position'),
    orgUnitId: uuid('org_unit_id').references(() => orgUnits.id, { onDelete: 'set null' }),
    active: boolean('active').notNull().default(true),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    note: text('note'),
    /** املاهای دیگر همین نام در فایل‌های Jira/اکسل (کمک به تطبیق خودکار) */
    aliases: text('aliases').array().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('employees_personnel_code_key').on(t.personnelCode),
    index('employees_normalized_idx').on(t.normalizedName),
    index('employees_active_idx').on(t.active),
    index('employees_org_unit_idx').on(t.orgUnitId),
  ],
).enableRLS();

/** رابطهٔ ارزیابی — مستقل از Employee تا ساختار انعطاف‌پذیر بماند */
export const relationships = pgTable(
  'relationships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    evaluatorId: uuid('evaluator_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    targetId: uuid('target_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    type: relationType('type').notNull(),
    active: boolean('active').notNull().default(true),
    order: integer('order').notNull().default(0),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('relationships_unique').on(t.evaluatorId, t.targetId, t.type),
    index('relationships_target_idx').on(t.targetId),
    index('relationships_evaluator_idx').on(t.evaluatorId),
  ],
).enableRLS();

/* ------------------------------------------------------ دوره‌های ارزیابی --- */

export const evaluationCycles = pgTable(
  'evaluation_cycles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    code: text('code').notNull(),
    description: text('description'),
    jalaliYear: integer('jalali_year').notNull(),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }).notNull(),
    deadline: timestamp('deadline', { withTimezone: true }),
    status: cycleStatus('status').notNull().default('DRAFT'),
    anonymity: anonymityMode('anonymity').notNull().default('ANONYMOUS'),
    /** اجازهٔ ثبت مجدد نظر برای یک رابطه */
    allowDuplicate: boolean('allow_duplicate').notNull().default(false),
    allowSelfEvaluation: boolean('allow_self_evaluation').notNull().default(false),
    publicLinkEnabled: boolean('public_link_enabled').notNull().default(true),
    /** وزن نمرهٔ مدیر و میانگین ذی‌نفعان در نمرهٔ نهایی */
    weightManager: doublePrecision('weight_manager').notNull().default(0.6),
    weightStakeholder: doublePrecision('weight_stakeholder').notNull().default(0.4),
    /** آستانه‌های تگ‌گذاری؛ null یعنی پیش‌فرض موتور تحلیل */
    thresholds: jsonb('thresholds'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('evaluation_cycles_code_key').on(t.code),
    index('evaluation_cycles_status_idx').on(t.status),
    index('evaluation_cycles_year_idx').on(t.jalaliYear),
  ],
).enableRLS();

export const cycleParticipants = pgTable(
  'cycle_participants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => evaluationCycles.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    /** آیا این فرد در این دوره ارزیابی می‌شود */
    evaluatedInCycle: boolean('evaluated_in_cycle').notNull().default(true),
    /** آیا این فرد در این دوره ارزیاب است */
    evaluatorInCycle: boolean('evaluator_in_cycle').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('cycle_participants_unique').on(t.cycleId, t.employeeId),
    index('cycle_participants_cycle_idx').on(t.cycleId),
  ],
).enableRLS();

/* --------------------------------------------------------- فرم ارزیابی ---- */

export const questions = pgTable(
  'questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => evaluationCycles.id, { onDelete: 'cascade' }),
    /** null یعنی برای همهٔ انواع رابطه نمایش داده شود */
    appliesTo: relationType('applies_to'),
    order: integer('order').notNull().default(0),
    text: text('text').notNull(),
    helpText: text('help_text'),
    type: questionType('type').notNull().default('SCALE'),
    required: boolean('required').notNull().default(true),
    /** سوالی که نمرهٔ این ارزیابی از آن ساخته می‌شود (در هر نوع رابطه یکی) */
    isPrimaryScore: boolean('is_primary_score').notNull().default(false),
    minValue: doublePrecision('min_value'),
    maxValue: doublePrecision('max_value'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('questions_cycle_idx').on(t.cycleId, t.appliesTo)],
).enableRLS();

export const questionOptions = pgTable(
  'question_options',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    order: integer('order').notNull().default(0),
    label: text('label').notNull(),
    /** درصد معادل این گزینه (۰ تا ۱۰۰) — مبنای محاسبهٔ نمره */
    percent: doublePrecision('percent'),
    /** شمارهٔ سطح در مقیاس این فرم (برای نمایش «گزینهٔ ۴ از ۵») */
    level: integer('level'),
    /** گزینه‌ای که در محاسبهٔ نمره وارد نمی‌شود (مثل «ستارهٔ مدیریت دارایی») */
    excluded: boolean('excluded').notNull().default(false),
    /** کلیدواژه‌های تطبیق متن گزینه هنگام Import از Jira */
    matchKeys: text('match_keys').array().notNull().default([]),
  },
  (t) => [index('question_options_question_idx').on(t.questionId)],
).enableRLS();

/* -------------------------------------------------- تخصیص و ثبت ارزیابی --- */

export const evaluationAssignments = pgTable(
  'evaluation_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => evaluationCycles.id, { onDelete: 'cascade' }),
    evaluatorId: uuid('evaluator_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    targetId: uuid('target_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    type: relationType('type').notNull(),
    status: assignmentStatus('status').notNull().default('PENDING'),
    /** توکن امن لینک مستقیم همین تخصیص */
    token: text('token').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('evaluation_assignments_token_key').on(t.token),
    uniqueIndex('evaluation_assignments_unique').on(t.cycleId, t.evaluatorId, t.targetId),
    index('evaluation_assignments_cycle_status_idx').on(t.cycleId, t.status),
    index('evaluation_assignments_evaluator_idx').on(t.evaluatorId),
    index('evaluation_assignments_target_idx').on(t.targetId),
  ],
).enableRLS();

export const evaluations = pgTable(
  'evaluations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => evaluationCycles.id, { onDelete: 'cascade' }),
    assignmentId: uuid('assignment_id').references(() => evaluationAssignments.id, {
      onDelete: 'set null',
    }),
    evaluatorId: uuid('evaluator_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    targetId: uuid('target_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    type: relationType('type').notNull(),

    /** نمرهٔ درصدی این ارزیابی (۰ تا ۱۰۰) از روی سوال مبنای نمره */
    score: doublePrecision('score'),
    scoreLevel: integer('score_level'),
    scoreMax: integer('score_max'),
    /** متن جمع‌شدهٔ پاسخ‌های تشریحی — برای تحلیل متن و جست‌وجو */
    comment: text('comment'),

    source: evaluationSource('source').notNull().default('FORM'),
    /** نسخهٔ ثبت؛ ثبت مجدد فقط وقتی دوره اجازه بدهد، با revision بالاتر */
    revision: integer('revision').notNull().default(1),
    supersededAt: timestamp('superseded_at', { withTimezone: true }),
    externalKey: text('external_key'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
    ipHash: text('ip_hash'),
    userAgent: text('user_agent'),
  },
  (t) => [
    /** قید منطقی جلوگیری از ثبت تکراری: یک نظر فعال برای هر (دوره، ارزیاب، فرد) */
    uniqueIndex('evaluations_unique_per_relation').on(
      t.cycleId,
      t.evaluatorId,
      t.targetId,
      t.revision,
    ),
    index('evaluations_cycle_target_idx').on(t.cycleId, t.targetId),
    index('evaluations_cycle_evaluator_idx').on(t.cycleId, t.evaluatorId),
    index('evaluations_submitted_idx').on(t.submittedAt),
  ],
).enableRLS();

export const evaluationAnswers = pgTable(
  'evaluation_answers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    evaluationId: uuid('evaluation_id')
      .notNull()
      .references(() => evaluations.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    optionId: uuid('option_id').references(() => questionOptions.id, { onDelete: 'set null' }),
    valueText: text('value_text'),
    valueNumber: doublePrecision('value_number'),
  },
  (t) => [
    uniqueIndex('evaluation_answers_unique').on(t.evaluationId, t.questionId),
    index('evaluation_answers_question_idx').on(t.questionId),
  ],
).enableRLS();

/* ---------------------------------------------------------------- تگ‌ها --- */

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    kind: tagKind('kind').notNull().default('MANUAL'),
    color: text('color'),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('tags_name_key').on(t.name)],
).enableRLS();

export const evaluationTags = pgTable(
  'evaluation_tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    evaluationId: uuid('evaluation_id')
      .notNull()
      .references(() => evaluations.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('evaluation_tags_unique').on(t.evaluationId, t.tagId)],
).enableRLS();

/** تگ دستی یک همکار در یک دوره (تگ‌های خودکار هنگام تحلیل محاسبه می‌شوند) */
export const employeeCycleTags = pgTable(
  'employee_cycle_tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => evaluationCycles.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('employee_cycle_tags_unique').on(t.cycleId, t.employeeId, t.tagId)],
).enableRLS();

/* ----------------------------------------------------------- کالیبراسیون -- */

export const calibrationDecisions = pgTable(
  'calibration_decisions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => evaluationCycles.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    status: decisionStatus('status').notNull().default('NONE'),
    approvedScore: doublePrecision('approved_score'),
    note: text('note'),
    decidedById: uuid('decided_by_id').references(() => adminUsers.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('calibration_decisions_unique').on(t.cycleId, t.employeeId),
    index('calibration_decisions_cycle_idx').on(t.cycleId),
  ],
).enableRLS();

/* ------------------------------------------------------ لینک‌های ارزیابی -- */

export const evaluationLinks = pgTable(
  'evaluation_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => evaluationCycles.id, { onDelete: 'cascade' }),
    type: linkType('type').notNull(),
    token: text('token').notNull(),
    label: text('label').notNull(),
    evaluatorId: uuid('evaluator_id').references(() => employees.id, { onDelete: 'cascade' }),
    active: boolean('active').notNull().default(true),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    maxUses: integer('max_uses'),
    usedCount: integer('used_count').notNull().default(0),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('evaluation_links_token_key').on(t.token),
    index('evaluation_links_cycle_idx').on(t.cycleId, t.type),
    index('evaluation_links_evaluator_idx').on(t.evaluatorId),
  ],
).enableRLS();

/* ------------------------------------------------ Import / Audit / Misc --- */

export const importBatches = pgTable(
  'import_batches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').notNull(),
    fileName: text('file_name').notNull(),
    status: text('status').notNull().default('PENDING'),
    summary: jsonb('summary'),
    createdById: uuid('created_by_id').references(() => adminUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('import_batches_created_idx').on(t.createdAt)],
).enableRLS();

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id').references(() => adminUsers.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id'),
    meta: jsonb('meta'),
    ip: text('ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('audit_logs_entity_idx').on(t.entity, t.entityId),
    index('audit_logs_created_idx').on(t.createdAt),
  ],
).enableRLS();

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

/** محدودسازی نرخ درخواست فرم عمومی — در دیتابیس تا بین ری‌استارت‌ها پایدار بماند */
export const rateLimitHits = pgTable(
  'rate_limit_hits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
    count: integer('count').notNull().default(1),
  },
  (t) => [
    uniqueIndex('rate_limit_hits_unique').on(t.key, t.windowStart),
    index('rate_limit_hits_window_idx').on(t.windowStart),
  ],
).enableRLS();

/* ------------------------------------------------------------- relations -- */

export const orgUnitsRelations = relations(orgUnits, ({ one, many }) => ({
  parent: one(orgUnits, { fields: [orgUnits.parentId], references: [orgUnits.id], relationName: 'orgTree' }),
  children: many(orgUnits, { relationName: 'orgTree' }),
  employees: many(employees),
}));

export const employeesRelations = relations(employees, ({ one, many }) => ({
  orgUnit: one(orgUnits, { fields: [employees.orgUnitId], references: [orgUnits.id] }),
  relationsAsEvaluator: many(relationships, { relationName: 'relEvaluator' }),
  relationsAsTarget: many(relationships, { relationName: 'relTarget' }),
  assignmentsAsEvaluator: many(evaluationAssignments, { relationName: 'asgEvaluator' }),
  assignmentsAsTarget: many(evaluationAssignments, { relationName: 'asgTarget' }),
  evaluationsGiven: many(evaluations, { relationName: 'evalEvaluator' }),
  evaluationsReceived: many(evaluations, { relationName: 'evalTarget' }),
  participations: many(cycleParticipants),
}));

export const relationshipsRelations = relations(relationships, ({ one }) => ({
  evaluator: one(employees, {
    fields: [relationships.evaluatorId],
    references: [employees.id],
    relationName: 'relEvaluator',
  }),
  target: one(employees, {
    fields: [relationships.targetId],
    references: [employees.id],
    relationName: 'relTarget',
  }),
}));

export const cyclesRelations = relations(evaluationCycles, ({ many }) => ({
  questions: many(questions),
  participants: many(cycleParticipants),
  assignments: many(evaluationAssignments),
  evaluations: many(evaluations),
  links: many(evaluationLinks),
  decisions: many(calibrationDecisions),
}));

export const cycleParticipantsRelations = relations(cycleParticipants, ({ one }) => ({
  cycle: one(evaluationCycles, {
    fields: [cycleParticipants.cycleId],
    references: [evaluationCycles.id],
  }),
  employee: one(employees, { fields: [cycleParticipants.employeeId], references: [employees.id] }),
}));

export const questionsRelations = relations(questions, ({ one, many }) => ({
  cycle: one(evaluationCycles, { fields: [questions.cycleId], references: [evaluationCycles.id] }),
  options: many(questionOptions),
  answers: many(evaluationAnswers),
}));

export const questionOptionsRelations = relations(questionOptions, ({ one, many }) => ({
  question: one(questions, { fields: [questionOptions.questionId], references: [questions.id] }),
  answers: many(evaluationAnswers),
}));

export const assignmentsRelations = relations(evaluationAssignments, ({ one, many }) => ({
  cycle: one(evaluationCycles, {
    fields: [evaluationAssignments.cycleId],
    references: [evaluationCycles.id],
  }),
  evaluator: one(employees, {
    fields: [evaluationAssignments.evaluatorId],
    references: [employees.id],
    relationName: 'asgEvaluator',
  }),
  target: one(employees, {
    fields: [evaluationAssignments.targetId],
    references: [employees.id],
    relationName: 'asgTarget',
  }),
  evaluations: many(evaluations),
}));

export const evaluationsRelations = relations(evaluations, ({ one, many }) => ({
  cycle: one(evaluationCycles, { fields: [evaluations.cycleId], references: [evaluationCycles.id] }),
  assignment: one(evaluationAssignments, {
    fields: [evaluations.assignmentId],
    references: [evaluationAssignments.id],
  }),
  evaluator: one(employees, {
    fields: [evaluations.evaluatorId],
    references: [employees.id],
    relationName: 'evalEvaluator',
  }),
  target: one(employees, {
    fields: [evaluations.targetId],
    references: [employees.id],
    relationName: 'evalTarget',
  }),
  answers: many(evaluationAnswers),
  tags: many(evaluationTags),
}));

export const evaluationAnswersRelations = relations(evaluationAnswers, ({ one }) => ({
  evaluation: one(evaluations, {
    fields: [evaluationAnswers.evaluationId],
    references: [evaluations.id],
  }),
  question: one(questions, { fields: [evaluationAnswers.questionId], references: [questions.id] }),
  option: one(questionOptions, {
    fields: [evaluationAnswers.optionId],
    references: [questionOptions.id],
  }),
}));

export const evaluationLinksRelations = relations(evaluationLinks, ({ one }) => ({
  cycle: one(evaluationCycles, {
    fields: [evaluationLinks.cycleId],
    references: [evaluationCycles.id],
  }),
  evaluator: one(employees, { fields: [evaluationLinks.evaluatorId], references: [employees.id] }),
}));

export const calibrationDecisionsRelations = relations(calibrationDecisions, ({ one }) => ({
  cycle: one(evaluationCycles, {
    fields: [calibrationDecisions.cycleId],
    references: [evaluationCycles.id],
  }),
  employee: one(employees, {
    fields: [calibrationDecisions.employeeId],
    references: [employees.id],
  }),
}));

/* ------------------------------------------------------------ type ها ---- */

export type AdminUser = typeof adminUsers.$inferSelect;
export type Employee = typeof employees.$inferSelect;
export type NewEmployee = typeof employees.$inferInsert;
export type Relationship = typeof relationships.$inferSelect;
export type EvaluationCycle = typeof evaluationCycles.$inferSelect;
export type Question = typeof questions.$inferSelect;
export type QuestionOption = typeof questionOptions.$inferSelect;
export type EvaluationAssignment = typeof evaluationAssignments.$inferSelect;
export type Evaluation = typeof evaluations.$inferSelect;
export type EvaluationAnswer = typeof evaluationAnswers.$inferSelect;
export type EvaluationLink = typeof evaluationLinks.$inferSelect;
export type CalibrationDecision = typeof calibrationDecisions.$inferSelect;
export type OrgUnit = typeof orgUnits.$inferSelect;
export type RelationTypeValue = (typeof relationType.enumValues)[number];
export type CycleStatusValue = (typeof cycleStatus.enumValues)[number];
export type DecisionStatusValue = (typeof decisionStatus.enumValues)[number];
export type AssignmentStatusValue = (typeof assignmentStatus.enumValues)[number];
export type QuestionTypeValue = (typeof questionType.enumValues)[number];
