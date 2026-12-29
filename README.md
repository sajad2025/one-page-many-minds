# One page, many minds

Send one page of text to up to six AI models at once, and see where their answers split.

- **Same model in every column:** the only difference is chance, so you see how much a model's answer varies.
- **Different models:** put OpenAI, Google Gemini, Grok, Claude and open models (through OpenRouter) side by side on the same page.
- **Per column:** pick the model, its thinking level and, where the company offers one, a fixed seed.

It is a plain web page with no server, no build step, no tracking and no outside code.

## Put it on GitHub Pages

1. Create a new public repository on GitHub.
2. Choose **Add file > Upload files** and drag in everything from this folder, including the `fonts` folder.
3. Commit the files.
4. Go to **Settings > Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
5. After a minute or two, your page is at https://sajad2025.github.io/one-page-many-minds/.

To try it on your own computer first, run `python3 -m http.server` in this folder and open `http://localhost:8000`.

## Using it

Open **Settings**, paste a key from any of the five companies, and choose your columns. One key is enough.

| Company | Get a key | Fixed seed |
| --- | --- | --- |
| OpenAI | https://platform.openai.com/api-keys | Yes, though OpenAI marks it as deprecated |
| Google Gemini | https://aistudio.google.com/apikey | Yes |
| Grok | https://console.x.ai | Yes |
| Claude | https://platform.claude.com/settings/keys | Not offered |
| OpenRouter (open models) | https://openrouter.ai/settings/keys | Most models |

Every column is random unless you type a seed into it. A seed is best effort: the same one can still give a different answer.

OpenRouter lists its free open models first, then those from the past year. For an older one, choose **Another OpenRouter model** and type its name.

## How keys are handled

- A key goes from the browser straight to the company it belongs to, and nowhere else. With OpenRouter, your page (not your key) is passed on to the company that runs the model. The page's security policy blocks every other address.
- By default, keys are forgotten when the tab closes. **Remember keys on this device** keeps them in that browser's storage, unencrypted.
- Each send makes one paid call per column, billed to the key's owner. Use a separate key with a low spending limit, and delete it when you're done.
- Never put a key in these files. Anything in a public repository can be read by anyone.

**If you host this for other people:** they are trusting your copy of the code with their keys. All your GitHub Pages sites share one address (`YOUR-NAME.github.io`), so any other project you publish there could read keys remembered by this one. A custom domain for this project avoids that.

## What gets sent

Your page, word for word, as a single message. The app adds no instructions of its own. Answers are kept only in the browser that asked for them.

## Good to know

- The page depends on each company accepting calls from a browser. Other developers' tests from November and December 2026 found that OpenAI, Google, xAI and Anthropic all do, and OpenRouter's server allowed it when checked on 28 December 2026. OpenAI advises against it, and xAI doesn't document it, so either could stop.
- New models appear without a code change, because the list is loaded from each company once a key is saved. The thinking levels for each model are in `providers.js`, which is the file to update when they change.
- If a model refuses a thinking level or a seed, its column shows what the company said.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The page and its security policy |
| `style.css` | How it looks, in light and dark |
| `providers.js` | Everything specific to the five companies |
| `app.js` | Settings, sending and comparing answers |
| `fonts/` | Newsreader and Hanken Grotesk, under the SIL Open Font License |
