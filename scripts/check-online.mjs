const base = process.env.APP_BASE_URL;
if (!base) throw new Error('APP_BASE_URL is missing.');
let healthy = false;
for (let i = 0; i < 5; i++) {
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/api/health`, { signal: AbortSignal.timeout(20000) });
    const body = await res.json();
    if (res.ok && body.ok === true) { healthy = true; break; }
  } catch { /* انتشار و DNS ممکن است چند لحظه زمان لازم داشته باشد. */ }
  await new Promise(resolve => setTimeout(resolve, 5000));
}
if (!healthy) throw new Error('Deployed, but /api/health is not ready. Check Database setup, Worker secrets, Supabase status and DNS.');
console.log('The public Worker can reach the database.');
