// The Terra-Vault: a species database. Only the Holo-Bloom entry matters for
// the challenge, but the Chrono-Fern entry is a red herring with the opposite
// care instructions, so you have to read the right one.
import { WorldScene } from './scene.js';
import { W, H, FONT, COLOR } from '../config.js';
import * as assets from '../engine/assets.js';
import { World } from '../engine/world.js';
import { panel, text, roundRect, measure } from '../engine/ui.js';
import { approach, ease, clamp, rand } from '../engine/fx.js';
import { analytics } from '../engine/analytics.js';
import { checkReboot } from './ecology.js';

const SPECIES = [
    {
        id: 'holo',
        name: 'Holo-Bloom',
        cls: 'TECHNO-ROSE',
        image: 'holobloom',
        text: 'The Holo-Bloom has delicate petals. It is vulnerable to diseases and bugs. It needs SOIL to root in. It does NOT need water - only DARKNESS to grow. WATER will harm it.',
    },
    {
        id: 'fern',
        name: 'Chrono-Fern',
        cls: 'TIME-FLORA',
        text: 'The Chrono-Fern grows backwards in time. It roots best in SAND, drinks plenty of WATER, and needs bright LIGHT all day.',
    },
    { id: 'lily', name: 'Echo-Lily', cls: 'SONIC-BLOOM', locked: true },
    { id: 'orchid', name: 'Void-Orchid', cls: 'DARK-PETAL', locked: true },
    { id: 'rose', name: 'Plasma-Rose', cls: 'ENERGY-FLORA', locked: true },
    { id: 'daisy', name: 'Quantum-Daisy', cls: 'PROBABILITY-FLOWER', locked: true },
];
const KEYWORDS = new Set(['SOIL', 'WATER', 'DARKNESS', 'SAND', 'LIGHT', 'NOT']);

const PODIUM = { x: 650, y: 575, w: 200, h: 100 };
const EXIT = { x: 600, y: 850, w: 350, h: 100 };

/** Modal: browse the species list and read entries. Resolves with the set of entries read. */
class SpeciesDB {
    constructor(game) {
        this.game = game;
        this.sel = 0;
        this.view = 'list'; // list | detail
        this.detailT = 0;
        this.read = new Set();
        this.denied = { i: -1, t: 0 };
        this.open = 0;
        this.closing = false;
        this.dead = false;
        this.t = 0;
        this.hits = [];
        this.promise = new Promise((r) => (this.resolve = r));
        this.box = { x: 228, y: 96, w: 1080, h: 760 };
    }

    close() {
        if (this.closing) return;
        this.closing = true;
        this.resolve(this.read);
    }

    openEntry(i) {
        const s = SPECIES[i];
        this.sel = i;
        if (s.locked) {
            this.game.audio.sfx('error');
            this.denied = { i, t: 0.9 };
            return;
        }
        this.game.audio.sfx('confirm');
        this.view = 'detail';
        this.detailT = 0;
        this.read.add(s.id);
        analytics.log('terra_vault_entry', { species: s.id });
    }

    handleAction(action) {
        if (this.closing) return;
        const audio = this.game.audio;
        if (this.view === 'detail') {
            if (action === 'interact' || action === 'back') {
                // First press finishes the typing, the next goes back.
                if (this.typed() < this.entry().text.length) this.detailT = 99;
                else {
                    audio.sfx('back');
                    this.view = 'list';
                }
            }
            return;
        }
        const col = this.sel % 2;
        const row = Math.floor(this.sel / 2);
        if (action === 'left' || action === 'right') this.sel = row * 2 + (1 - col);
        else if (action === 'up') this.sel = ((row + 2) % 3) * 2 + col;
        else if (action === 'down') this.sel = ((row + 1) % 3) * 2 + col;
        else if (action === 'interact') return this.openEntry(this.sel);
        else if (action === 'back') {
            audio.sfx('back');
            return this.close();
        } else return;
        audio.sfx('move');
    }

    handlePointer(type, x, y) {
        if (this.closing) return;
        const hit = this.hits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
        if (hit) this.game.cursor = 'pointer';
        if (type === 'move' && hit?.type === 'card') this.sel = hit.i;
        if (type !== 'down' || !hit) return;
        if (hit.type === 'card') this.openEntry(hit.i);
        else if (hit.type === 'back') this.handleAction('back');
        else if (hit.type === 'close') this.close();
    }

    entry() {
        return SPECIES[this.sel];
    }

    typed() {
        return Math.floor(this.detailT * 70);
    }

    update(dt) {
        this.t += dt;
        this.detailT += dt;
        this.open = approach(this.open, this.closing ? 0 : 1, 12, dt);
        if (this.closing && this.open < 0.02) this.dead = true;
        this.denied.t = Math.max(0, this.denied.t - dt);
        // Soft typing ticks while the entry types out.
        if (this.view === 'detail' && this.typed() < this.entry().text.length && this.t - (this.lastTick || 0) > 0.07) {
            this.lastTick = this.t;
            this.game.audio.sfx('blip', { pitch: 900 });
        }
    }

    draw(ctx) {
        const k = ease.outCubic(clamp(this.open, 0, 1));
        if (k <= 0.01) return;
        this.hits = [];
        const b = this.box;
        ctx.save();
        ctx.fillStyle = `rgba(0, 0, 0, ${0.5 * k})`;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = k;
        ctx.translate(0, (1 - k) * 40);
        panel(ctx, b.x, b.y, b.w, b.h, { glow: 18 });
        // Scanlines for a holographic feel
        ctx.save();
        roundRect(ctx, b.x, b.y, b.w, b.h, 10);
        ctx.clip();
        ctx.fillStyle = 'rgba(0, 255, 255, 0.025)';
        for (let y = b.y + ((this.t * 30) % 6); y < b.y + b.h; y += 6) ctx.fillRect(b.x, y, b.w, 2);
        ctx.restore();

        text(ctx, 'TERRA-VAULT · SPECIES DATABASE', W / 2, b.y + 48, { font: `22px ${FONT.pixel}`, color: COLOR.cyan, align: 'center', glow: 10 });
        if (this.view === 'list') this.drawList(ctx);
        else this.drawDetail(ctx);
        ctx.restore();
    }

    drawList(ctx) {
        const b = this.box;
        const cw = 470;
        const ch = 150;
        const gx = 40;
        const gy = 30;
        const x0 = W / 2 - cw - gx / 2;
        const y0 = b.y + 100;
        SPECIES.forEach((s, i) => {
            const x = x0 + (i % 2) * (cw + gx);
            const y = y0 + Math.floor(i / 2) * (ch + gy);
            const focused = i === this.sel;
            const denied = this.denied.i === i && this.denied.t > 0;
            const shake = denied ? Math.sin(this.t * 60) * 6 * this.denied.t : 0;
            ctx.save();
            ctx.translate(shake, 0);
            roundRect(ctx, x, y, cw, ch, 10);
            ctx.fillStyle = denied ? 'rgba(120, 10, 20, 0.6)' : focused ? 'rgba(0, 60, 70, 0.75)' : 'rgba(0, 20, 30, 0.6)';
            ctx.fill();
            ctx.strokeStyle = s.locked ? (focused ? '#AA5566' : '#553344') : focused ? COLOR.cyan : '#00AAAA';
            ctx.lineWidth = focused ? 3 : 2;
            if (focused) {
                ctx.shadowColor = s.locked ? '#FF5577' : COLOR.cyan;
                ctx.shadowBlur = 12;
            }
            ctx.stroke();
            ctx.shadowBlur = 0;
            text(ctx, s.name.toUpperCase(), x + 26, y + 48, { font: `bold 26px ${FONT.mono}`, color: s.locked ? '#776677' : '#FFFFFF' });
            text(ctx, `CLASS: ${s.cls}`, x + 26, y + 84, { font: `18px ${FONT.mono}`, color: s.locked ? '#665566' : COLOR.cyan });
            const status = denied ? 'ACCESS DENIED' : s.locked ? '🔒 LOCKED' : this.read.has(s.id) ? '✓ READ' : '● AVAILABLE';
            const statusColor = denied ? '#FF5577' : s.locked ? '#885566' : this.read.has(s.id) ? COLOR.success : COLOR.gold;
            text(ctx, status, x + 26, y + 122, { font: `bold 17px ${FONT.mono}`, color: statusColor });
            ctx.restore();
            this.hits.push({ type: 'card', i, x, y, w: cw, h: ch });
        });
        text(ctx, 'Arrows/WASD choose  ·  E open  ·  ESC close', W / 2, b.y + b.h - 34, { font: `16px ${FONT.mono}`, color: COLOR.muted, align: 'center' });
        this.hits.push({ type: 'close', x: b.x + b.w - 60, y: b.y + 10, w: 50, h: 50 });
        text(ctx, '✕', b.x + b.w - 34, b.y + 44, { font: `bold 24px ${FONT.mono}`, color: COLOR.muted, align: 'center' });
    }

    drawDetail(ctx) {
        const b = this.box;
        const s = this.entry();
        const imgX = b.x + 50;
        const imgY = b.y + 100;
        const imgW = 360;
        const imgH = 430;

        // Picture frame
        roundRect(ctx, imgX, imgY, imgW, imgH, 10);
        ctx.fillStyle = 'rgba(0, 30, 40, 0.6)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
        const img = s.image && assets.img(s.image);
        const reveal = ease.outCubic(clamp(this.detailT / 0.6, 0, 1));
        if (img) {
            const sc = Math.min((imgW - 40) / img.width, (imgH - 40) / img.height);
            const w = img.width * sc;
            const h = img.height * sc;
            ctx.save();
            ctx.globalAlpha *= reveal * (0.92 + 0.08 * Math.sin(this.t * 13));
            ctx.beginPath();
            ctx.rect(imgX, imgY + imgH * (1 - reveal), imgW, imgH * reveal);
            ctx.clip();
            ctx.drawImage(img, imgX + (imgW - w) / 2, imgY + (imgH - h) / 2 + Math.sin(this.t * 1.5) * 4, w, h);
            ctx.restore();
        } else {
            // No picture on file: glitchy static.
            ctx.save();
            roundRect(ctx, imgX, imgY, imgW, imgH, 10);
            ctx.clip();
            for (let i = 0; i < 26; i++) {
                ctx.fillStyle = `rgba(0, ${150 + Math.floor(rand(0, 100))}, ${150 + Math.floor(rand(0, 100))}, ${rand(0.03, 0.12)})`;
                ctx.fillRect(imgX, imgY + rand(0, imgH), imgW, rand(2, 14));
            }
            ctx.restore();
            text(ctx, 'IMAGE', imgX + imgW / 2, imgY + imgH / 2 - 14, { font: `18px ${FONT.pixel}`, color: '#557788', align: 'center' });
            text(ctx, 'CORRUPTED', imgX + imgW / 2, imgY + imgH / 2 + 18, { font: `18px ${FONT.pixel}`, color: '#557788', align: 'center' });
        }

        // Title + text
        const tx = imgX + imgW + 50;
        const tw = b.x + b.w - tx - 50;
        text(ctx, s.name.toUpperCase(), tx, imgY + 30, { font: `30px ${FONT.pixel}`, color: COLOR.cyan, glow: 10 });
        text(ctx, `CLASS: ${s.cls}`, tx, imgY + 72, { font: `bold 18px ${FONT.mono}`, color: COLOR.gold });
        this.drawRichText(ctx, s.text.slice(0, this.typed()), tx, imgY + 130, tw, 36);

        const done = this.typed() >= s.text.length;
        ctx.save();
        ctx.globalAlpha *= done ? 0.6 + 0.4 * Math.sin(this.t * 4) : 0.5;
        text(ctx, done ? '◀ Press E to go back' : 'Press E to skip', W / 2, b.y + b.h - 34, { font: `bold 17px ${FONT.mono}`, color: COLOR.yellow, align: 'center' });
        ctx.restore();
        this.hits.push({ type: 'back', x: b.x, y: b.y + b.h - 70, w: b.w, h: 60 });
    }

    /** Word-wrapped text with care keywords highlighted. */
    drawRichText(ctx, str, x, y, maxW, lineH) {
        const font = `22px ${FONT.mono}`;
        const bold = `bold 22px ${FONT.mono}`;
        ctx.save();
        ctx.textBaseline = 'alphabetic';
        const space = measure(ctx, ' ', font);
        let cx = x;
        let cy = y;
        for (const word of str.split(' ')) {
            if (!word) continue;
            const bare = word.replace(/[^A-Z]/g, '');
            const hot = KEYWORDS.has(bare) && bare === word.replace(/[^A-Za-z]/g, '');
            const f = hot ? bold : font;
            const w = measure(ctx, word, f);
            if (cx + w > x + maxW && cx > x) {
                cx = x;
                cy += lineH;
            }
            text(ctx, word, cx, cy, { font: f, color: hot ? COLOR.gold : '#E0FFFF', glow: hot ? 6 : 0, glowColor: COLOR.gold });
            cx += w + space;
        }
        ctx.restore();
    }
}

export class TerraVaultScene extends WorldScene {
    static assets = ['vaultBg', 'finn', 'ratioR', 'ratioL', 'holobloom'];

    get stage() { return 2; }
    get header() { return 'BIO-DOME - TERRA-VAULT'; }
    get music() { return 'ecology'; }

    enter() {
        this.world = new World({
            bounds: { minY: 640 },
            player: { x: 745, y: 700 },
            ratio: { x: 690, y: 720, following: true },
            interactables: [
                { id: 'podium', name: 'Species Database', ...PODIUM, markerY: 450, prompt: 'to open the species database', priority: 1 },
                { id: 'exit', name: 'Exit', ...EXIT, markerY: EXIT.y - 10, prompt: 'to leave the Terra-Vault' },
            ],
        });
    }

    objective() {
        const eco = this.p.ecology;
        if (!eco.infoRead) return { text: 'Read the Holo-Bloom entry in the database' };
        return { text: 'Head back to the Garden Bench', tip: 'The exit is at the bottom.' };
    }

    update(dt) {
        super.update(dt);
        checkReboot(this);
    }

    async interact(id) {
        if (id === 'podium') return this.useDatabase();
        if (id === 'exit') return this.leave();
    }

    async useDatabase() {
        const eco = this.p.ecology;
        this.sfx('boot');
        const read = await this.openModal(new SpeciesDB(this.game));
        if (read.has('holo') && !eco.infoRead) {
            eco.infoRead = true;
            this.game.save();
            analytics.log('terra_vault_info_read');
            await this.say('Ratio', 'Did you get all that? Bio-Bot does EXACTLY what you tell it. Nothing more, nothing less.');
        } else if (read.has('fern') && !read.has('holo') && !eco.infoRead) {
            await this.say('Ratio', "That was the Chrono-Fern. We're growing a Holo-Bloom, remember? Read the right entry.");
        }
    }

    async leave() {
        const c = await this.choose('Ratio', 'Ready to head back?', ['To the Garden Bench', 'To the Bio-Dome garden', 'Stay here']);
        if (c === 0) this.game.goTo('workbench', {}, { duration: 0.6 });
        else if (c === 1) this.game.goTo('biodome', { from: 'bench' }, { duration: 0.6 });
    }

    draw(ctx) {
        this.drawBackground(ctx, 'vaultBg');
        // The database screen glows when you are near it.
        const near = this.world.nearby?.id === 'podium';
        const pulse = 0.5 + 0.5 * Math.sin(this.t * 2);
        ctx.save();
        const g = ctx.createRadialGradient(760, 520, 10, 760, 520, 160);
        g.addColorStop(0, `rgba(0, 255, 200, ${(near ? 0.22 : 0.1) + pulse * 0.06})`);
        g.addColorStop(1, 'rgba(0, 255, 200, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(600, 360, 320, 320);
        ctx.restore();
        this.world.drawActors(ctx);
    }
}
