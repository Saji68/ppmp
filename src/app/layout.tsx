import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'سامانه تجربه همکاری',
  description: 'ثبت، مدیریت و تحلیل ارزیابی عملکرد و تجربه همکاری کارکنان',
  icons: { icon: '/assets/mark.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#014a69',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        {/* تم ذخیره‌شدهٔ کاربر پیش از رنگ‌آمیزی صفحه اعمال می‌شود تا پرش رنگ نداشته باشیم */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('ce:theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
