# PageTuck

PDF and image tools that run entirely in your browser. Your files never leave your device.

**[Open PageTuck](https://jibi13.github.io/pagetuck/)**: free, with nothing to install.

| Tool | What it does |
| --- | --- |
| **Images to PDF** | Turns images into a PDF, with a choice of page size and margin |
| **Combine** | Joins PDFs and images into one PDF, in any order |
| **Compress** | Shrinks images and the pictures inside PDFs, keeping PDF text selectable |
| **Convert images** | Changes images to JPG, PNG or WebP |
| **PDF to images** | Saves all or some PDF pages as JPG, PNG or WebP |

There are no accounts, uploads or tracking.

## Privacy

All the work happens on your device. The page also carries a
[security policy](index.html) that tells the browser to block scripts from
contacting any other server.

## Run it on your computer

There is nothing to install or build, but browsers need the files to come from a
local web server. With Python, run this in the project folder:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Any other static web server works too.

## Use it as a Chrome extension

1. On GitHub, choose **Code → Download ZIP**, then unzip it somewhere you will keep it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the unzipped folder that contains `manifest.json`.
4. Click the PageTuck icon to open it in a tab.

The extension asks for no permissions and works offline. To make a ZIP for the Chrome
Web Store, run `extension/package.sh`.

## Put it online

PageTuck is a plain static site. On GitHub, open **Settings → Pages**, choose
**Deploy from a branch**, then pick `main` and `/ (root)`.

## Good to know

- Password-protected PDFs aren't supported. Remove the password first.
- Combining PDFs turns form fields into plain text, and drops bookmarks.
- Compressing or combining a digitally signed PDF invalidates its signature.
- PDFs that are mostly text may not get any smaller. If so, you get the original back.
- HEIC photos only open in browsers that support them, such as Safari.
- Some browsers, including Safari, can't create WebP files.
- Very large files may run out of memory, especially on phones.

## Contributing

Bug reports and improvements are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

PageTuck is released under the [MIT licence](LICENSE). It includes
[pdf-lib](https://github.com/Hopding/pdf-lib) 1.17.1 (MIT) and
[PDF.js](https://github.com/mozilla/pdf.js) 6.5.438 (Apache 2.0). Their licences,
and those of the parts they include, are in the `vendor` folder.
