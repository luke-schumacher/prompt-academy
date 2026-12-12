// Scripted backup lines for every AI-generated moment. They are used when the
// AI endpoint is not configured, offline, slow, or out of quota, so the game is
// always fully playable. Keep event names in sync with
// netlify/functions/ai-dialogue.js.

/** Who speaks each AI line (default: Ratio). */
export const EVENT_SPEAKER = {
    gary_chat: 'GARY',
};

export const FALLBACKS = {
    // ---------------------------------------------------------------- tutorial
    ratio_unsure: [
        "Not sure? Wonderful. Another lost student. Just what I needed.",
        "You don't know why you're here? Join the club, friend.",
    ],
    ratio_refuse_sync: [
        "Well, there's nowhere else to go anyway.",
        "Suit yourself, but there's nothing else to do out here.",
        "Your call, friend, but you're kind of stuck otherwise.",
    ],
    ratio_synced: [
        "Welcome to the mess. Let's go, the door's that way.",
        "All right then, there's the door. Give me a hand, will you? Obviously I don't have one.",
    ],
    door_first_error: [
        "This door keeps forgetting it's a door. Tell it what it is, what's true, and what to do.",
        "Ugh, it forgot what it is again. Remind it who it is, what's true, and what to do.",
    ],
    door_wrong_identity: [
        "The door doesn't need a new job. Remind it that it's a door.",
        "Now it's confused about what it even is. Tell it it's a door!",
    ],
    door_wrong_state: [
        "Closer! But the door still thinks it can't open. Tell it something true about its lock.",
        "It knows it's a door now. Does it know it's unlocked?",
    ],
    door_wrong_action: [
        "It knows what it is and that it's unlocked. Now tell it the one thing we want it to do.",
        "Almost! You gave it the wrong job. What do doors do when we want to walk in?",
    ],
    door_opened: [
        "See? Tell a machine who it is, what's true, and what to do. Works every time.",
        "Hmph. Not bad. That's how you talk to machines, friend.",
    ],

    // --------------------------------------------------------------- courtyard
    courtyard_enter: [
        "See that heap of bolts by the east wall? That's GARY. Let's find out what's wrong with him.",
        "The groundskeeper, GARY, is slumped over on the right side. Go check on him.",
    ],
    gary_need_parts: [
        "We need to find the parts first. Look around the yard.",
        "GARY's missing his chips. They must be scattered around here somewhere.",
    ],
    chip_found: (v) =>
        v.partsLeft > 0
            ? [
                `Nice, the ${v.item}! ${v.partsLeft} more to go.`,
                `Got the ${v.item}. Still missing: ${(v.missing || []).join(' and ')}.`,
            ]
            : [
                `That's the ${v.item}, all three chips! Back to GARY.`,
                'All three chips found. Let\'s go wake up GARY.',
            ],
    gary_chat: [
        "Thank you again, friend. The Bio-Dome entrance is open now, if you're curious.",
        'My circuits are grateful. If you need anything, I shall be right here.',
        'The grounds are peaceful again, thanks to you. The Bio-Dome awaits, friend.',
    ],

    // ---------------------------------------------------------------- bio-dome
    bio_wrong: [
        "You're making the Bio-Bot sad. Think about what the Terra-Vault said!",
        'Wrong! Bio-Bot does exactly what you say. So say the right thing.',
    ],
    bio_reboot: [
        'Spectacular. You broke the Bio-Bot. Use the reboot time to think about what you did.',
        'Now it needs a nap. Go reread the Terra-Vault while it reboots, friend.',
    ],
};
