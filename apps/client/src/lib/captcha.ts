import { secureRandom } from "@/lib/secure-random";

/**
 * Captcha sederhana yang dibuat dan dicek di browser (halaman masuk dan lupa password).
 * Hanya penghalang ringan; batas permintaan sebenarnya ada di server.
 */

// 6 karakter, minimal 1 digit, 1 huruf kecil, 1 huruf besar. Tanpa 0/1/l/I/O yang mudah tertukar.
export function generateCaptchaCode(): string {
  const lowers = "abcdefghijkmnopqrstuvwxyz";
  const uppers = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = lowers + uppers + digits;

  let out = "";
  const length = 6;
  while (true) {
    out = "";
    for (let i = 0; i < length; i++) {
      out += all[Math.floor(secureRandom() * all.length)];
    }
    if (/[0-9]/.test(out) && /[a-z]/.test(out) && /[A-Z]/.test(out)) break;
  }

  return out;
}

// Data URL PNG dari teks captcha; "" kalau canvas tidak tersedia.
export function renderCaptchaImage(text: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 50;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // background
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, "#0f172a");
  grad.addColorStop(1, "#1e293b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // noise
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = `rgba(255,255,255,0.${Math.floor(secureRandom() * 4) + 2})`;
    ctx.beginPath();
    ctx.moveTo(secureRandom() * canvas.width, secureRandom() * canvas.height);
    ctx.lineTo(secureRandom() * canvas.width, secureRandom() * canvas.height);
    ctx.stroke();
  }

  ctx.font = "bold 28px 'Courier New', monospace";
  ctx.fillStyle = "#e2e8f0";
  const chars = text.split("");
  const spacing = canvas.width / (chars.length + 1);
  chars.forEach((ch, i) => {
    const x = spacing * (i + 1);
    const y = canvas.height / 2 + 10;
    const angle = (secureRandom() - 0.5) * 0.4;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillText(ch, -8, 0);
    ctx.restore();
  });

  return canvas.toDataURL("image/png");
}
