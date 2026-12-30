# An AI inside the browser

A small AI that runs in the tab itself. It needs no key and no money, and nothing leaves the computer. It is a flavour of what the [Assistant](../harbour-os/controls/assistant.md) can use.

The library is `@mlc-ai/web-llm`, version 0.2.84 (Apache 2.0), and exactly that one. It needs WebGPU, which most computers with Chrome or Edge have, and newer Android phones with Chrome 121 or later. The idea and the choice of models come from [Browser Agent](https://www.jkershaw.com/Browser-agent/).

## How well small ones do

Measured on 29 December 2026 on an ordinary processor, with the same models in another format (`Q4_K_M`), so how fast they are on a graphics chip isn't known from this. Two lists of 20 requests each, such as "make it dark please", "copy sea.txt to ocean.txt", "who was Alan Turing?" and "write me a short poem". The words were polished on the first list only.

| Model | Download | With our words until then, one JSON object | With [one plain line](../harbour-os/controls/assistant/small.md#choosing), first list | The same, second list |
| --- | --- | --- | --- | --- |
| Qwen3 0.6B | 0.4 GB | 8 of 20, and 8 of 20 | 19 of 20 | 17 of 20 |
| Qwen3 1.7B | 1 GB | 14 of 20 on the first | Not tried | 18 of 20 |

- **The words matter more than the model.** The small ones know what is meant and stumble over the form: asked for dark colours in JSON, 0.6B wrote `"do": "dark"`. One line, a verb for each thing, and examples in the instructions took it from 8 to 17 requests that it had never seen.
- The same examples as messages back and forth, in place of a list in the instructions, gave 13 of 20.
- Saying what came back, with [words of its own](../harbour-os/controls/assistant/small.md#saying-what-came-of-it): 0.6B 11 of 12, 1.7B 12 of 12. The one wrong answer was a yes to "is there a file called sea.txt?" with a list in which it wasn't.
- What still goes wrong: a value copied from an example (it looked up "volcano" for the Titanic), and a wrong action for a folder.
- Browser Agent has measured more, on a graphics card: 0.6B fetches and answers right in 97 to 100 of 100 with one step at a time, and splitting "do X, then Y" in code took it from 15 to 95 of 100.
- On 23 December, with JSON, Qwen3 4B (2.5 GB) got 14 of 15 other requests. It hasn't been tried with the new words.
- They are `Qwen3-0.6B-q4f16_1-MLC`, which needs 1.4 GB of graphics memory, `Qwen3-1.7B-q4f16_1-MLC`, which needs 2 GB, and `Qwen3-4B-q4f16_1-MLC`, which needs 3.4 GB. The first wrote a proper poem on an Android phone, at 7 tokens a second. A graphics card without `shader-f16` needs the names with `q4f32_1`, and a little more memory.
- Forcing the answer into the right shape with a grammar didn't make any of them choose better.
- An example such as `/home/me/NAME` or `/home/me/notes.txt` in the instructions is sometimes copied as it is. Describe a path in words.

## What to know

- The models have room for about 4,000 tokens, which is less than the full list of controls takes. Give it a short list of its own, and only the last few messages.
- `CreateMLCEngine(id, { initProgressCallback })` downloads the model, keeps it in the browser's storage and starts it. `engine.chat.completions.create` then speaks OpenAI's format. With these models it doesn't take `tools`, so the actions go into the instructions, and the answer is read as a line. `extra_body: { enable_thinking: false }` makes it answer at once.
- **Never a `temperature` of 0.** The library divides by 0.000001 then. On 29 December 2026 an Android phone answered with nonsense in a dozen languages, with 0.2.89 and with 0.2.84 alike, while Browser Agent on the same phone, with 0.2.84 and 0.6, wrote a proper poem. This is the likely reason and not a proven one. `temperature: 0.6` with `top_p: 0.1` takes nearly always the likeliest word, and has no such numbers in it.
- **Version 0.2.84 and not 0.2.89,** because that is the one known to work on that phone. A newer one is only taken after it has answered sensibly on a phone.
- The library is 7 MB. Load it only when somebody chooses this AI. It fetches the models from `huggingface.co` and a small program for each from `raw.githubusercontent.com`.
- `hasModelInCache(id)` says whether it is there already, and `deleteModelAllInfoInCache(id)` gives the space back. The files are in the browser's caches whose names start with `webllm/`. `engine.interruptGenerate()` stops an answer, and `engine.unload()` frees the graphics memory.
- It loads in a page with Harbour OS's headers. On a computer without a graphics card it starts, with Chromium's `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader`, but gave no answer in five minutes. Test everything around it with a pretend engine, and the engine on a real computer.
