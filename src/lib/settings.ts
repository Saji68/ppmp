/** کلیدهای تنظیمات عمومی سامانه — هرکدام یک ردیف در جدول settings */
export const SETTING_KEYS = ['orgName', 'baseUrl', 'finishMessage'] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

export const SETTING_DEFAULTS: Record<SettingKey, string> = {
  orgName: '',
  baseUrl: '',
  finishMessage: 'با تشکر از وقتی که گذاشتید؛ نظر شما با موفقیت ثبت شد.',
};
