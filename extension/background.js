// PageTuck opens in a full tab, because Chrome closes small pop-ups as soon as
// you choose a file. This needs no permissions.
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'index.html' }));
