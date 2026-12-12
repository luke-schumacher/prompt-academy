import { Game } from './engine/game.js';
import { SCENES } from './scenes/index.js';
import { DEBUG, START_SCENE } from './config.js';
import { clearLegacy } from './engine/save.js';

clearLegacy();

const canvas = document.getElementById('game');
const game = new Game(canvas, SCENES);
if (DEBUG) window.game = game;

// --- Buttons under the screen -------------------------------------------
const byId = (id) => document.getElementById(id);
const muteBtn = byId('btn-mute');

function bind(id, fn) {
    byId(id).addEventListener('click', (e) => {
        game.audio.unlock();
        fn();
        // Return keyboard focus to the game so Space/Enter don't re-press the button.
        e.currentTarget.blur();
        canvas.focus({ preventScroll: true });
    });
}

bind('btn-save', () => game.save(true));
bind('btn-load', () => game.loadSaved());
bind('btn-new', () => {
    if (window.confirm('Start a new game? Your current save will be deleted.')) game.newGame();
});
bind('btn-mute', () => game.toggleMute());

function syncMute(muted) {
    muteBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
    muteBtn.setAttribute('aria-pressed', String(muted));
}
syncMute(game.audio.muted);
game.audio.onChange(syncMute);

// --- Boot -----------------------------------------------------------------
// Wait (briefly) for the web fonts so canvas text never flashes in a fallback font.
const fonts = Promise.race([
    Promise.all([
        document.fonts.load('20px "Press Start 2P"'),
        document.fonts.load('bold 20px "Roboto Mono"'),
        document.fonts.load('20px "Roboto Mono"'),
    ]),
    new Promise((resolve) => setTimeout(resolve, 3000)),
]).catch(() => {});

const first = START_SCENE && SCENES[START_SCENE] ? START_SCENE : 'title';
game.boot(first, fonts);
canvas.focus({ preventScroll: true });
