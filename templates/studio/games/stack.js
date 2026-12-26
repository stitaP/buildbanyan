// settings: goal, speed, colors [list], sky [top, bottom]
const goal = set.goal || 25, high = 40, colors = set.colors || ["#2f9e58", "#57bb5f", "#a5dc5a", "#ffc93c", "#ff9a2e", "#ec4a5c", "#8a4fd0", "#4f9fe8"]; let blocks, now, dir, view, bits, streak;
const base = () => H - 90;
game({
  start() { const w = Math.min(300, W * 0.5); blocks = [{ x: (W - w) / 2, w }]; now = { x: 0, w }; dir = 1; view = 0; bits = []; streak = 0; },
  update(dt) {
    now.x += dir * ((set.speed || 230) + score() * 9) * dt; if (now.x < 0) { now.x = 0; dir = 1; } if (now.x + now.w > W) { now.x = W - now.w; dir = -1; }
    for (const b of bits) { b.vy += 1300 * dt; b.y += b.vy * dt; } bits = bits.filter((b) => b.y < H + 100 + view); view += (Math.max(0, blocks.length * high - H * 0.5) - view) * Math.min(1, dt * 6);
    if (!(pressed("action") || pressed("down") || pointer.tapped)) return;
    const last = blocks.at(-1), left = Math.max(last.x, now.x), right = Math.min(last.x + last.w, now.x + now.w), y = base() - blocks.length * high; if (right - left < 6) { shake(10); return lose(); }
    if (Math.abs(now.x - last.x) < 7) { now.x = last.x; now.w = last.w; streak++; sound("win"); if (streak >= 3) now.w = Math.min(now.w + 14, 320, W - now.x); spark(now.x + now.w / 2, y + view); } else { streak = 0; bits.push({ x: now.x < last.x ? now.x : right, w: now.w - (right - left), y, vy: 0, i: blocks.length }); now.x = left; now.w = right - left; sound("tap"); }
    blocks.push({ x: now.x, w: now.w }); score(1); if (score() >= goal) return win("The tower is finished!"); now = { x: dir > 0 ? 0 : W - now.w, w: now.w };
  },
  draw() { sky(...(set.sky || ["#ffe3b3", "#8fd0ff"])); c.save(); c.translate(0, view); rect(0, base() + high, W, 400, "#2f7d4a"); blocks.forEach((b, i) => { rect(b.x, base() - i * high, b.w, high - 2, colors[i % colors.length], 7); rect(b.x + 6, base() - i * high + 5, Math.max(0, b.w - 12), 5, "rgba(255,255,255,.35)", 3); }); for (const b of bits) rect(b.x, b.y, b.w, high - 2, colors[b.i % colors.length], 7); if (state !== "lost") rect(now.x, base() - blocks.length * high, now.w, high - 2, colors[blocks.length % colors.length], 7); c.restore(); text(`${score()} / ${goal}`, W / 2, 50, 40, "#0f1a2e"); },
});
