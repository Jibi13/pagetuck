# Contributing

Thanks for helping.

## Reporting a bug

Open an issue with your browser and its version, what you did, and what happened.
Please don't attach private documents.

## Changing the code

1. Start a local server, as described in the [README](README.md).
2. Make your change. There is no build step, so refresh the page to see it.
3. Open <http://localhost:8000/tests/> and check that every test passes.
4. Open a pull request. The same tests run there in Chrome.

| File | What's in it |
| --- | --- |
| `js/app.js` | The page, and the list of tools |
| `js/pdf.js` | Creating, combining, compressing and drawing PDFs |
| `js/images.js` | Opening, resizing and converting images |
| `js/zip.js` | The "Download all" ZIP file |
| `tests/tests.js` | Tests |

## Ground rules

- Files must never leave the user's device. No uploads, analytics or outside scripts.
- Keep it simple. A new option should help most people who use that tool.
- Add a test when you fix a bug or add a feature.
