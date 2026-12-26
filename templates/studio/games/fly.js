// settings: hero, prize, goal, gap (size of the opening), speed, sky [top, bottom], wall (colour)
const goal = set.goal || 20; let y, vy, walls, next, tilt;
game({
  start() { y = H * 0.42; vy = 0; walls = []; next = 0.6; tilt = 0; },
  update(dt) {
    const pace = (set.speed || 210) + score() * 5, x = W * 0.25, gap = Math.max(170, (set.gap || 250) - score() * 3);
    if (pressed("action") || pressed("up") || pointer.tapped) { vy = -430; sound("jump"); } vy += 1250 * dt; y += vy * dt; tilt += (vy / 900 - tilt) * Math.min(1, dt * 10);
    next -= dt; if (next <= 0) { walls.push({ x: W + 40, mid: rand(gap / 2 + 60, H - gap / 2 - 90), gap }); next = 1.55 * 210 / pace; }
    for (const w of walls) { w.x -= pace * dt; const me = { x: x - 20, y: y - 18, w: 40, h: 36 }; if (hit(me, { x: w.x, y: 0, w: 70, h: w.mid - w.gap / 2 }) || hit(me, { x: w.x, y: w.mid + w.gap / 2, w: 70, h: H })) { shake(12); sound("hit"); return lose(); } if (!w.got && w.x + 35 < x) { w.got = true; score(1); sound("point"); spark(x + 20, w.mid); if (score() >= goal) return win(); } }
    walls = walls.filter((w) => w.x > -90); if (y > H - 40 || y < -60) { sound("hit"); lose(); }
  },
  draw() {
    sky(...(set.sky || ["#8fd0ff", "#fdf3d0"])); for (let i = 0; i < 5; i++) circle(((i * 260 - clock * 18) % 1300 + 1300) % 1300 - 120, 90 + (i % 3) * 70, 34 + (i % 2) * 14, "rgba(255,255,255,.65)"); const bark = set.wall || "#7a5236";
    for (const w of walls) { rect(w.x, -20, 70, w.mid - w.gap / 2 + 20, bark, 10); rect(w.x, w.mid + w.gap / 2, 70, H, bark, 10); rect(w.x - 8, w.mid - w.gap / 2 - 26, 86, 26, "#3fae5a", 12); rect(w.x - 8, w.mid + w.gap / 2, 86, 26, "#3fae5a", 12); if (!w.got) picture(set.prize || "star", w.x + 35, w.mid, 38); }
    rect(0, H - 26, W, 30, "#2f7d4a"); c.save(); c.translate(W * 0.25, y); c.rotate(tilt); picture(set.hero || "bird", 0, 0, 62); c.restore(); text(`${score()} / ${goal}`, W / 2, 44, 36, "#0f1a2e");
  },
});
