# Niàn 唸

Photograph Chinese text. Pinyin appears at once; the meaning is then corrected to fit the scene.

## Run it

Needs [Node.js](https://nodejs.org) 20.11 or newer.

    npm install
    ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
    npm start

Open the address it prints. Without a Claude sign-in, the pinyin and rough dictionary meanings still work.

## How it works

1. `ocr/worker.js` runs on the phone: `det.onnx` finds text, `rec.onnx` reads it, `dict.txt` gives pinyin and a rough meaning (grey).
2. The text, not the photo, goes to Claude in one request. Corrected meanings replace the grey ones as they arrive.
3. "Something off?" sends the photo itself to a stronger model.

To change how it translates, edit `fixPrompt` in `index.html`. Models are set at the top of `server.mjs`.

## Before putting it on the public internet

Anyone who can open the server can spend your Claude credit. Add sign-in or stricter limits first.

## Credits

PP-OCRv6 models from PaddleOCR (Apache 2.0), ONNX Runtime Web (MIT), CC-CEDICT (CC BY-SA 4.0; shortened by `tools/build-dict.mjs`).
