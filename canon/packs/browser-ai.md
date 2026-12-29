# An AI inside the browser

A small AI that runs in the tab itself. It needs no key and no money, and nothing leaves the computer. It is a flavour of what the [Assistant](../harbour-os/controls/assistant.md) can use.

The library is `@mlc-ai/web-llm`, version 0.2.84 (Apache 2.0), and exactly that one. It needs WebGPU, which most computers with Chrome or Edge have, and newer Android phones with Chrome 121 or later. The idea and the choice of models come from [Browser Agent](https://www.jkershaw.com/Browser-agent/).

## How well small ones do

Measured on 23 December 2026 with requests such as "make it dark please", "copy sea.txt to ocean.txt" and "which programs did I run today?". The AI was given the instructions in [The small AI](../harbour-os/controls/assistant/small.md), and had to answer with one line of JSON. It ran on an ordinary processor, with the same models in another format, so how fast they are on a graphics card isn't known.

| Model | Download | Right, of 15 requests the instructions weren't tuned on |
| --- | --- | --- |
| Qwen3 0.6B | 0.4 GB | Not tried on these. 7 of 15 on the first ones. It invents actions, such as `play` |
| Qwen3 1.7B | 1 GB | 12 |
| Qwen3 4B | 2.5 GB | 14 |

- The words matter as much as the model. With the first instructions 1.7B got 13 of the 15 requests we had been trying, and all 15 after some polishing, and then only 8 of 15 new ones. Say what each screen is for and what a command is good for, and always judge with requests that are new.
- What it gets wrong is a wrong screen, a made-up action, or a file written where another action was meant. The last one can destroy something, so it is prevented.
- So 1.7B is the smallest that is of any use.
- What it does next was measured too, on ten cases: the action's answer comes back, and it has to say something true about it, or go on with the second half of what was asked. 1.7B got 10 of 10, and 4B got 9 of 10, because it put both actions in its first answer and then took them both for done. So it can do one or two steps, and it admits a failure. Nobody has measured longer work.
- Give it few actions. The same 4B model with the full list of 22 actions got "make it dark" wrong, and then said that it had done it.
- 1.7B is the one to offer first, and 4B for computers with a good graphics card. They are `Qwen3-1.7B-q4f16_1-MLC`, which needs 2 GB of graphics memory, and `Qwen3-4B-q4f16_1-MLC`, which needs 3.4 GB. A graphics card without `shader-f16` needs the names with `q4f32_1`, and a little more memory.
- Forcing the answer into the right shape with a grammar didn't make any of them choose better.
- An example such as `/home/me/NAME` or `/home/me/notes.txt` in the instructions is sometimes copied as it is. Describe a path in words.

## What to know

- The models have room for about 4,000 tokens, which is less than the full list of controls takes. Give it a short list of its own, and only the last few messages.
- `CreateMLCEngine(id, { initProgressCallback })` downloads the model, keeps it in the browser's storage and starts it. `engine.chat.completions.create` then speaks OpenAI's format. With these models it doesn't take `tools`, so the actions go into the instructions, and the answer is read as JSON. `extra_body: { enable_thinking: false }` makes it answer at once.
- **Not version 0.2.89.** With it both sizes answered with nonsense in a dozen languages on an Android phone, on 29 December 2026. On the same phone Browser Agent, with 0.2.84, wrote a proper poem with Qwen3 0.6B. A newer version is only taken after it has answered sensibly on a real phone.
- The library is 7 MB. Load it only when somebody chooses this AI. It fetches the models from `huggingface.co` and a small program for each from `raw.githubusercontent.com`.
- `hasModelInCache(id)` says whether it is there already, and `deleteModelAllInfoInCache(id)` gives the space back. The files are in the browser's caches whose names start with `webllm/`. `engine.interruptGenerate()` stops an answer, and `engine.unload()` frees the graphics memory.
- It loads in a page with Harbour OS's headers. On a computer without a graphics card it starts, with Chromium's `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader`, but gave no answer in five minutes. Test everything around it with a pretend engine, and the engine on a real computer.
