import Link from 'next/link';

export default function Home() {
  return (
    <div className="pub">
      <header className="pub-top">
        <div className="in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/mark.png" alt="کارگزاری مفید" />
          <div>
            <h1 className="display">سامانه تجربه همکاری</h1>
            <p>ارزیابی ۳۶۰ درجه — مدیران و ذی‌نفعان</p>
          </div>
        </div>
      </header>
      <main className="pub-body">
        <div className="pub-card">
          <h2 className="display">ثبت نظر با لینک دعوت انجام می‌شود</h2>
          <p className="lead">
            برای ثبت نظر، از لینکی که برایتان ارسال شده استفاده کنید. این لینک شما را مستقیم به فرم
            ارزیابی می‌برد و نیازی به ساخت حساب کاربری یا ورود ندارید.
          </p>
          <Link className="btn primary" href="/admin">
            ورود مدیر سامانه
          </Link>
        </div>
      </main>
      <footer className="app">سامانه داخلی ارزیابی عملکرد و تجربه همکاری</footer>
    </div>
  );
}
