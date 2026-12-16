<div align="center">

# kharcha

**a personal finance assistant you talk to like a friend, running fully on your laptop**

<img alt="Qwen3 4B" src="https://img.shields.io/badge/Qwen3%204B-b6c4ff?style=flat-square&labelColor=1e1f25&logo=huggingface&logoColor=e3e1e9"> <img alt="Ollama" src="https://img.shields.io/badge/Ollama-dce1ff?style=flat-square&labelColor=1e1f25&logo=ollama&logoColor=e3e1e9"> <img alt="Node.js 22" src="https://img.shields.io/badge/Node.js%2022-c6c6d0?style=flat-square&labelColor=1e1f25&logo=nodedotjs&logoColor=e3e1e9"> <img alt="SQLite" src="https://img.shields.io/badge/SQLite-b6c4ff?style=flat-square&labelColor=1e1f25&logo=sqlite&logoColor=e3e1e9"> <img alt="GTX 1650" src="https://img.shields.io/badge/GTX%201650%20·%204%20GB-dce1ff?style=flat-square&labelColor=1e1f25&logo=nvidia&logoColor=e3e1e9">

```text
question → agent picks a tool → code does the maths → figures checked → answer
```

![the agent suggesting a food limit](docs/agent.png)

<img alt="logging two spends from one message" src="docs/logging.png" width="49%"> <img alt="ways to afford a laptop" src="docs/afford.png" width="49%">

<sub>the figures in the screenshots are made up</sub>

</div>

## What's in it

- log spends by just saying them: "took an auto for 85 and had dosa for 140"
- ask "can i buy a 60k laptop?" and get a plan from your balance, salary and bills
- an agent with 12 tools that looks things up, compares months and works out what-ifs
- it suggests limits and goals, but nothing changes until you press yes
- remembers what you tell it, in a list you can see and clear
- understands Hinglish, finds double entries, reads bank SMS (Kotak, Bank of Baroda) and statement CSVs
- no account, no cloud, no API key

## How the agent works

A tool-calling loop in about 120 lines, with no framework. The model only picks tools and writes the reply; ordinary code does every sum.

- a JSON schema is enforced while the model writes, so every step is a valid tool call
- the first step has to be a lookup, and it gets five at most
- an amount or percentage that isn't in a tool result sends the answer back once, then that sentence is cut

## Results

30 messages and 12 questions about a made-up person, never used for tuning. One run each on a Ryzen 5 5600H and a GTX 1650, with 4-bit models.

| | rules only | qwen3 4b | qwen3 8b |
|---|---:|---:|---:|
| messages fully understood | 14/30 | 23/30 | **24/30** |
| seconds per message | | **1.2** | 3.3 |
| answers using only real figures | | 12/12 | 12/12 |
| answers with a wrong claim | | **2/12** | 4/12 |
| seconds per answer | | **14.1** | 39.1 |

Times are medians. Wrong claims were judged by reading each answer against the data: a real figure can still be used wrongly. The 8B was slower and no better at advice, so the 4B is the default. Every answer is in [`evals/results`](evals/results).

## Run

Needs [Node.js](https://nodejs.org) 22.13+ and [Ollama](https://ollama.com).

```bash
git clone https://github.com/ahadarshx/kharcha.git
cd kharcha
ollama pull qwen3:4b
npm run demo     # made-up data, http://localhost:4748
npm start        # your own data, http://localhost:4747
```

Your data stays in one SQLite file in `~/.local/share/kharcha`. Optional: `qwen3:8b` for the Deep setting, `qwen3-vl:4b` for payment screenshots, and [Whisper](https://github.com/openai/whisper) for voice.

## Test

```bash
npm test                                            # unit tests
npm install && npx playwright install firefox
npm run test:e2e                                    # the whole app in a browser
npm run eval -- test rules quick deep               # the table above
```

## Layout

| | |
|---|---|
| `public/js/ai/` | the agent, its tools and the figure check |
| `public/js/language/` | amounts, dates, commands, bank SMS |
| `public/js/finance/` | balances, budgets, what you can afford |
| `server/` | Node, SQLite, Ollama, Whisper |
| `evals/` | test sets, scorer, results |

## Limits

It is a small test set, so treat it as a check, not a benchmark. Categories are the weakest part, mostly for Hinglish and unusual shops. The agent often suggests a limit in words without showing the yes button, and can word it as already done when nothing has changed. Voice isn't covered by the tests. Rupees only, and not financial advice.

<sub>Qwen3 · Ollama · Node.js · SQLite · GSAP · Lenis · Manrope</sub>
