# Chrome Web Store listing

Copy each part into the matching box in the
[developer dashboard](https://chrome.google.com/webstore/devconsole).

## Store listing

**Name and summary:** filled in from `manifest.json`.

**Description:**

```text
PageTuck gives you simple PDF and image tools that work on your own device. Your files are never uploaded.

WHAT YOU CAN DO
• Images to PDF: turn photos and pictures into a PDF, with a choice of page size and margins
• Combine: join PDFs and images into one PDF, in the order you want
• Compress: make PDFs and images smaller, while PDF text stays selectable
• Convert images: switch between JPG, PNG and WebP
• PDF to images: save every page, or just the ones you need

PRIVATE BY DESIGN
• Files are processed in your browser and never leave your device
• No account, ads or tracking
• Asks for no browser permissions
• Works without an internet connection

HOW TO USE IT
1. Click the PageTuck icon to open it in a tab.
2. Choose a tool and add your files.
3. Download the result.

GOOD TO KNOW
• Password-protected PDFs aren't supported.
• PDFs that are mostly text may not get much smaller.
• Very large files depend on your computer's memory.

PageTuck is free and open source under the MIT licence. See the code or report a problem:
https://github.com/Jibi13/pagetuck
```

**Category:** Tools

**Language:** English (United Kingdom)

**Graphics**

| Box | File |
| --- | --- |
| Store icon | `extension/icon-128.png` |
| Screenshots | `store/screenshot-1.jpg` to `store/screenshot-5.jpg` |
| Small promo tile | `store/promo-small.jpg` |

**Homepage URL:** https://jibi13.github.io/pagetuck/

**Support URL:** https://github.com/Jibi13/pagetuck/issues

## Privacy

**Single purpose:**

```text
PageTuck converts, combines and compresses PDF and image files that the user chooses, entirely on the user's device.
```

**Permission justification:** none needed, because the extension requests no permissions.

**Remote code:** No, I am not using remote code. All scripts and WebAssembly files are inside the package.

**Data usage:** leave every data type unticked, because nothing is collected or sent.
Then read the three certifications and tick them if you agree.

**Privacy policy URL:** https://jibi13.github.io/pagetuck/privacy.html

## Distribution

Free, public, all regions.
