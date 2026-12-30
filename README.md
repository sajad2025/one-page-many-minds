# One page, many minds

Send one prompt to up to six AI models at once and compare their answers side by side.

**[Open the app](https://sajad2025.github.io/one-page-many-minds/)**

- **Compare models:** OpenAI, Google Gemini, Grok, Claude, and open models through OpenRouter.
- **Measure consistency:** run the same model in several columns to see how much its answers vary.
- **Ask about files:** attach `.pdf`, `.tex`, `.txt` and `.md` files, and every model gets the same text with your prompt. PDFs are converted to text in your browser, without their images.
- **Control each column:** choose the model, the thinking level and, where supported, a fixed seed.

## Getting started

1. Open the app and go to **Settings**.
2. Add an API key from at least one provider: [OpenAI](https://platform.openai.com/api-keys), [Google Gemini](https://aistudio.google.com/apikey), [Grok](https://console.x.ai), [Claude](https://platform.claude.com/settings/keys) or [OpenRouter](https://openrouter.ai/settings/keys).
3. Back on the page, pick a model for each column under the prompt box (**+ Add** for more), write your prompt and press **Send**.

Each send makes one API call per column, billed to your own account. Chat subscriptions such as ChatGPT Plus usually don't include API access.

## Privacy

- There is no server and no tracking. Your keys, text and attached files go directly from your browser to the providers you choose. OpenRouter passes your text and files on to the company running the model.
- Keys are forgotten when you close the tab, unless you choose to remember them on your device, where they are stored unencrypted. Use a separate key with a low spending limit.

## Run it locally

The app is plain HTML, CSS and JavaScript, with no build step.

```sh
git clone https://github.com/sajad2025/one-page-many-minds.git
cd one-page-many-minds
python3 -m http.server
```

Then open http://localhost:8000. Provider and model settings are in [`providers.js`](providers.js).

PDF reading uses [PDF.js](https://mozilla.github.io/pdf.js/), under the [Apache License 2.0](pdfjs/LICENSE). Fonts: Newsreader and Hanken Grotesk, under the [SIL Open Font License](fonts/).
