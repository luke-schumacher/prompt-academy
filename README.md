# “Generate...Summarize...Create”: Why do your AI-assistants behave the way they do?

This is an active project for the Interdisciplinary Project course, being developed by Mohsen Hassan Nejad, Jacob Solaña, Isabella Anderson, and Luke Schumacher.

Our goal is to create an interactive platform that helps users understand how AI models behave the way they do: by unmasking the hidden system prompts and behavior patterns embedded in different AI agents and characters.

---

## AI Academy (the game)

A pixel-art browser game for ages 10–13. Each puzzle is a small lesson in how
instructions and system prompts shape what a machine does:

| Part | Puzzle | Lesson |
| --- | --- | --- |
| Tutorial | Build a command for the door from **who it is**, **what is true** and **what to do** | The three parts of a system prompt |
| Level 1 | Tune GARY's three chips (memory, rhythm and mirrored-controls minigames), then install them in the right order | Order matters: think, then talk, then feel |
| Level 2 | Read the Terra-Vault (watch out for the wrong entry), then write Bio-Bot's growing instructions | Machines do exactly what you say, and core rules beat instructions |

Ratio and GARY have AI-written lines. If the AI isn't available, they use
scripted lines instead, so the game is always fully playable.

### Play locally

You need [Node.js](https://nodejs.org) 18 or newer. Nothing else to install.

```bash
node dev-server.js        # or: npm run dev
```

Then open http://localhost:8888. To get AI lines locally, copy `.env.example`
to `.env` and fill it in.

To pick models, `node scripts/try-models.js` lists the models your key can use,
and `node scripts/try-models.js MODEL_A MODEL_B` plays every AI line with each
one and shows how long it took.

Useful URL flags:

| Flag | What it does |
| --- | --- |
| `?offline` | Never call the AI; always use the scripted lines |
| `?debug` | Shows FPS and exposes `window.game` in the console |
| `?debug&hitboxes` | Also draws walls and interaction zones |
| `?debug&scene=courtyard` | Jumps straight to a scene (`tutorial`, `courtyard`, `biodome`, `terravault`, `workbench`, `ending`, ...) |

### Deploying (Netlify)

`netlify.toml` already points Netlify at `V2.0/` (the site) and
`netlify/functions/` (the server code). In **Project configuration → Environment
variables**, set:

| Variable | Example | Notes |
| --- | --- | --- |
| `LLM_API_BASE` | `https://your-provider.example/v1` | The part before `/chat/completions` |
| `LLM_API_KEY` | `sk-...` | Or `LLM_API_KEYS=key1,key2` to rotate several keys |
| `LLM_MODEL` | `model-a,model-b` | The model ID; a second one after a comma is a backup, used when the first errors, is slow or answers nothing |
| `LLM_REASONING_EFFORT` | `none` | Optional; for models that "think" first. Dropped automatically if a model rejects it |
| `LLM_EXTRA_BODY` | `{"chat_template_kwargs":{"enable_thinking":false}}` | Optional; provider-specific JSON added to each request |
| `LLM_MAX_TOKENS` | `120` | Optional; raise it for "thinking" models |
| `AI_RATE_LIMIT_PER_MIN` | `150` | Optional; lines per minute per IP. A whole class shares one school IP |

Changed variables only take effect after the next deploy.

Any OpenAI-compatible chat completions API works (university or NRW AI
services, OpenRouter, Groq, a local Ollama...). The old `GROQ_API_KEY_1..3`
variables still work as a fallback. Players never see the keys: the browser
only sends an event name such as `door_opened`, and the prompts live in
`netlify/functions/ai-dialogue.js`.

### Project layout

```
V2.0/
  index.html, css/style.css     the page: one canvas plus the buttons below it
  js/main.js                    starts the game and wires up the buttons
  js/config.js                  sizes, colours, speeds, URL flags
  js/engine/                    loop and scene transitions, input, audio,
                                dialogue box, walking/collisions, particles,
                                UI drawing, fill-in-the-blank panel, save,
                                analytics, AI client
  js/scenes/                    one file per scene (title, intro, tutorial,
                                courtyard, resonance minigames, Bio-Dome, ...)
  js/data/lines.js              scripted backup lines for every AI moment
  assets/                       art and music
netlify/functions/
  ai-dialogue.js                writes Ratio's and GARY's lines
  log-analytics.js              logs gameplay events
dev-server.js                   local server for the site and functions
scripts/try-models.js           compare AI models before choosing one
```

Progress is saved in the browser (`localStorage`, key `promptAcademy.save.v2`)
on every important step, and with the **Save Game** button.

---

## Live Demo (V1 chatbot prototype)

<a href="https://technejad.github.io/chatbot_demo/" target="_blank">
<img src="https://static.streamlit.io/badges/streamlit_badge_black_white.svg" alt="Live Demo"/>
</a>
