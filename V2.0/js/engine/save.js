// Save data. Only a small, explicit progress object is stored (not the whole
// game state), so saves stay tiny and survive code changes.

const KEY = 'promptAcademy.save.v2';
const LEGACY_KEYS = ['meMyselfAiSave_v5', 'ecologyLevelSave_v1', 'bgMusicTime'];

export function freshProgress() {
    return {
        v: 2,
        scene: 'tutorial',
        playTime: 0,
        stats: { doorAttempts: 0, chipMistakes: 0, garyErrors: 0, bioMistakes: 0, refusals: 0 },
        tutorial: { controlsExplained: false, syncStep: 0, synced: false, doorHintShown: false, doorOpen: false },
        courtyard: {
            introDone: false,
            questActive: false,
            inventory: { brain: false, language: false, personality: false },
            garyFixed: false,
            complete: false,
        },
        ecology: { introDone: false, infoRead: false, mistakes: 0, cooldownUntil: 0, refusalSeen: false, solved: false, endLogged: false },
    };
}

/** Copy values from `saved` onto `base`, keeping only known keys and types. */
function merge(base, saved) {
    if (!saved || typeof saved !== 'object') return base;
    for (const key of Object.keys(base)) {
        if (!(key in saved)) continue;
        const b = base[key];
        const s = saved[key];
        if (b && typeof b === 'object' && !Array.isArray(b)) merge(b, s);
        else if (typeof s === typeof b) base[key] = s;
    }
    return base;
}

export function loadProgress() {
    try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!data || data.v !== 2) return null;
        return merge(freshProgress(), data);
    } catch {
        return null;
    }
}

export function saveProgress(progress) {
    try {
        localStorage.setItem(KEY, JSON.stringify(progress));
        return true;
    } catch {
        return false;
    }
}

export function clearProgress() {
    localStorage.removeItem(KEY);
}

/** Remove save keys left behind by the old three-page version. */
export function clearLegacy() {
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
}
