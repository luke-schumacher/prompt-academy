// Bits shared by the Bio-Dome scenes: the Bio-Bot reboot cooldown and the
// Bio-Bot sprite drawing.
import { FONT, COLOR } from '../config.js';
import * as assets from '../engine/assets.js';
import { text } from '../engine/ui.js';
import { World } from '../engine/world.js';

/** Seconds left on the Bio-Bot reboot (0 when it is online). */
export function rebootLeft(progress) {
    const until = progress.ecology.cooldownUntil || 0;
    return Math.max(0, (until - Date.now()) / 1000);
}

/** Call every frame: brings Bio-Bot back online once the reboot is over. */
export function checkReboot(scene) {
    const eco = scene.p.ecology;
    if (eco.cooldownUntil && Date.now() >= eco.cooldownUntil) {
        eco.cooldownUntil = 0;
        eco.mistakes = 0;
        scene.game.save();
        scene.game.audio.sfx('boot');
        scene.game.toast('Bio-Bot is back online!', COLOR.success);
        return true;
    }
    return false;
}

export function formatTime(seconds) {
    const s = Math.ceil(seconds);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Draw Bio-Bot. mood: 'idle' | 'happy' | 'sad'. Blinks now and then when idle.
 * Returns nothing; (x, y) is the top-left of a 2:3 box.
 */
export function drawBioBot(ctx, t, x, y, w, { mood = 'idle', rebooting = false, shadow = true, bob = 3 } = {}) {
    const h = w * 1.5;
    const dy = rebooting ? 0 : Math.sin(t * 2.2) * bob;
    if (shadow) World.shadow(ctx, x + w / 2, y + h * 0.97, w * 0.32, w * 0.07, 0.3);
    ctx.save();
    if (rebooting) ctx.globalAlpha *= 0.45;
    if (mood === 'happy') assets.draw(ctx, 'bioHappy', x, y + dy, w, h);
    else if (mood === 'sad') assets.draw(ctx, 'bioSad', x, y + dy, w, h);
    else {
        const blink = t % 3.2 > 3.05;
        if (blink && assets.img('bioBlink')) assets.drawFrame(ctx, 'bioBlink', 1, 2, x, y + dy, w, h);
        else assets.draw(ctx, 'bioIdle', x, y + dy, w, h);
    }
    ctx.restore();
}

/** Countdown ring shown over Bio-Bot while it reboots. */
export function drawRebootRing(ctx, cx, cy, secondsLeft, total, t, r = 34) {
    const k = Math.max(0, Math.min(1, 1 - secondsLeft / total));
    ctx.save();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = COLOR.cyan;
    ctx.shadowColor = COLOR.cyan;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // A small spinner inside
    ctx.strokeStyle = 'rgba(0, 255, 255, 0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, t * 5, t * 5 + Math.PI * 1.2);
    ctx.stroke();
    text(ctx, 'REBOOTING', cx, cy - r - 16, { font: `bold 15px ${FONT.mono}`, color: COLOR.cyan, align: 'center', glow: 6 });
    text(ctx, formatTime(secondsLeft), cx, cy + r + 24, { font: `bold 18px ${FONT.mono}`, color: '#FFFFFF', align: 'center' });
    ctx.restore();
}
