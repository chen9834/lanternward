// Canvas HUD for LANTERNWARD: circular minimap with the dashed pilgrim
// route, a task card naming the next tower, title, tutorial and settlement.
import { TOWERS, LAMPS, VILLAGES, ROUTE } from './layout.js';

const GOLD = '#e5b96a';
const PANEL = 'rgba(26,34,52,0.88)';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMinimap(ctx, state, px, pz, view) {
  const cx = 70, cy = 70, r = 54;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.clip();
  if (view && view.bakedMap) {  // baked valley light map as minimap ground
    ctx.globalAlpha = 0.85;
    ctx.drawImage(view.bakedMap, cx - r, cy - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }
  const mapX = (x) => cx + (x / 200) * (r - 6);
  const mapY = (z) => cy + (z / 130) * (r - 6);
  // River hint.
  ctx.strokeStyle = 'rgba(90,140,180,0.55)'; ctx.lineWidth = 5;
  ctx.beginPath();
  for (let x = -200; x <= 200; x += 16) {
    const z = 34 * Math.sin(x * 0.011 + 0.6) + 12 * Math.sin(x * 0.027);
    if (x === -200) ctx.moveTo(mapX(x), mapY(z)); else ctx.lineTo(mapX(x), mapY(z));
  }
  ctx.stroke();
  // Dashed golden route.
  ctx.strokeStyle = '#f5b041'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ROUTE.forEach(([x, z], i) => {
    if (i === 0) ctx.moveTo(mapX(x), mapY(z)); else ctx.lineTo(mapX(x), mapY(z));
  });
  ctx.stroke(); ctx.setLineDash([]);
  // Villages as warm squares, lamps as dots, towers as diamonds.
  VILLAGES.forEach((v, i) => {
    ctx.fillStyle = state.villages[i] ? '#ffca66' : '#5a6a8a';
    ctx.fillRect(mapX(v.x) - 3, mapY(v.z) - 3, 6, 6);
  });
  LAMPS.forEach((lamp, i) => {
    ctx.beginPath(); ctx.arc(mapX(lamp.x), mapY(lamp.z), 2.6, 0, Math.PI * 2);
    ctx.fillStyle = state.lamps[i] ? '#ffe9a8' : '#7787a8'; ctx.fill();
  });
  TOWERS.forEach((t, i) => {
    const x = mapX(t.x), y = mapY(t.z);
    ctx.beginPath();
    ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y);
    ctx.closePath();
    ctx.fillStyle = state.towers[i] ? '#ffb84d' : '#2a3550';
    ctx.fill(); ctx.strokeStyle = GOLD; ctx.lineWidth = 1.4; ctx.stroke();
  });
  // Side-quest markers in cyan (main route stays gold).
  if (view && view.quests) {
    ctx.fillStyle = '#5fd4d8';
    if (view.quests.bridge !== 'done') {
      ctx.beginPath(); ctx.arc(mapX(-6), mapY(13), 3.4, 0, Math.PI * 2); ctx.fill();
    }
    if (view.quests.bell !== 'done') {
      ctx.beginPath(); ctx.arc(mapX(58), mapY(-38), 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Pulsing ring on the current objective.
  if (view && view.target) {
    const pr = 7 + Math.sin((view.time || 0) * 4) * 2.2;
    ctx.beginPath(); ctx.arc(mapX(view.target.x), mapY(view.target.z), pr, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(mapX(view.target.x), mapY(view.target.z), 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fff0b3'; ctx.fill();
  }
  // Player arrow.
  ctx.save();
  ctx.translate(mapX(px), mapY(pz));
  ctx.rotate(Math.atan2(Math.cos(state.heading), Math.sin(state.heading)) + Math.PI);
  ctx.beginPath();
  ctx.moveTo(0, -7); ctx.lineTo(4.5, 5); ctx.lineTo(-4.5, 5); ctx.closePath();
  ctx.fillStyle = '#fff4cc'; ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4; ctx.stroke();
}

function drawTaskCard(ctx, w, title, sub, view) {
  const cw = 276, ch = 58, x = w - cw - 16, y = 16; // +12px right inner padding
  roundRect(ctx, x, y, cw, ch, 10);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#ffb84d';
  ctx.beginPath(); ctx.arc(x + 24, y + ch / 2, 11, 0, Math.PI * 2); ctx.fill();
  if (view && view.target) { // direction arrow, up = straight ahead
    const bearing = Math.atan2(view.target.x - view.px2, view.target.z - view.pz2);
    let rel = bearing - (view.camYaw || 0);
    const ang = -rel - Math.PI / 2;
    ctx.save();
    ctx.translate(x + 24, y + ch / 2); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-4, -4.5); ctx.lineTo(-1.5, 0);
    ctx.lineTo(-4, 4.5); ctx.closePath();
    ctx.fillStyle = '#26304a'; ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#fff4cc';
  ctx.font = 'bold 21px "Noto Sans CJK SC", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, x + 44, y + 20);
  ctx.fillStyle = '#c8d2e8';
  ctx.font = '16px "Noto Sans CJK SC", sans-serif';
  ctx.fillText(sub, x + 44, y + 43);
}

export function drawHud(ctx, w, h, view) {
  ctx.clearRect(0, 0, w, h);
  drawMinimap(ctx, view.state, view.px, view.pz, view);
  if (view.showTitle) {
    const scrim = ctx.createLinearGradient(0, 0, 430, 0);
    scrim.addColorStop(0, 'rgba(18,26,48,0.62)');
    scrim.addColorStop(1, 'rgba(18,26,48,0)');
    ctx.fillStyle = scrim; ctx.fillRect(0, 0, 430, 104);
    ctx.fillStyle = '#fff4cc';
    ctx.font = 'bold 30px "Noto Serif CJK SC", serif';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(10,16,36,0.95)'; ctx.shadowBlur = 7;
    ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 2;
    ctx.fillText('燃灯原', 140, 40);
    ctx.font = 'bold 15px sans-serif';
    ctx.fillStyle = GOLD;
    ctx.fillText('L A N T E R N W A R D', 141, 66);
    ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
  }
  drawTaskCard(ctx, w, view.taskTitle, view.taskSub, view);
  if (view.tutorial) { // single-line translucent strip, never over the player
    const label = '新手教程 · WASD 滑行 · SHIFT 展帆 · 点击锁视角(Esc) · 靠近石灯自动点燃';
    ctx.font = 'bold 16px "Noto Sans CJK SC", sans-serif';
    const cw = Math.min(w - 40, ctx.measureText(label).width + 44);
    const ch = 34, x = (w - cw) / 2, y = h - ch - 10;
    roundRect(ctx, x, y, cw, ch, 10);
    ctx.fillStyle = 'rgba(26,34,52,0.78)'; ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff4cc';
    ctx.fillText(label, w / 2, y + ch / 2 + 1);
    ctx.textAlign = 'left';
  }
  if (view.banner) { // modest poster line: smaller, lower, dark backing
    ctx.font = 'bold 25px "Noto Serif CJK SC", serif';
    const tw = ctx.measureText(view.banner).width;
    const bx = (w - tw) / 2 - 22, by = 82;
    const grad = ctx.createLinearGradient(bx, 0, bx + tw + 44, 0);
    grad.addColorStop(0, 'rgba(16,22,38,0)');
    grad.addColorStop(0.18, 'rgba(16,22,38,0.55)');
    grad.addColorStop(0.82, 'rgba(16,22,38,0.55)');
    grad.addColorStop(1, 'rgba(16,22,38,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(bx, by - 21, tw + 44, 42);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff4cc';
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8;
    ctx.fillText(view.banner, w / 2, by + 1);
    ctx.shadowBlur = 0;
    ctx.textAlign = 'left';
  }
  if (view.settlement) {
    ctx.fillStyle = 'rgba(16,22,38,0.55)';
    ctx.fillRect(0, 0, w, h);
    const cw = 460, ch = 196, x = (w - cw) / 2, y = (h - ch) / 2;
    roundRect(ctx, x, y, cw, ch, 16);
    ctx.fillStyle = PANEL; ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff4cc';
    ctx.font = 'bold 40px "Noto Serif CJK SC", serif';
    ctx.fillText('山 谷 重 明', w / 2, y + 52);
    ctx.font = '19px "Noto Sans CJK SC", sans-serif';
    ctx.fillStyle = '#dbe4f5';
    ctx.fillText(`3/3 烽火塔已燃 · 10/10 石灯长明 · 支线 ${view.questDone || 0}/2`, w / 2, y + 96);
    ctx.font = '16px "Noto Sans CJK SC", sans-serif';
    ctx.fillStyle = '#9fb0cc';
    ctx.fillText('概念原案：Gemini（Google）', w / 2, y + 130);
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 18px "Noto Sans CJK SC", sans-serif';
    ctx.fillText('按 R 再走一程 · 重置山谷', w / 2, y + 164);
    ctx.textAlign = 'left';
  }
}
