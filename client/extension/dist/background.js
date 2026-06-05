"use strict";
const TRACKER_BASE_URL = 'http://localhost:3000/';
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type !== 'OPEN_TRACKER')
        return false;
    const payload = message.payload;
    const url = buildTrackerUrl(payload.data);
    chrome.tabs.create({ url }, () => {
        const error = chrome.runtime.lastError;
        if (error) {
            sendResponse({ ok: false, error: error.message });
            return;
        }
        sendResponse({ ok: true, url });
    });
    return true;
});
function buildTrackerUrl(data) {
    const params = [
        ['company', data.company],
        ['role', data.role],
        ['platform', data.platform],
        ['url', data.url],
        ['jobDescription', data.jobDescription],
    ]
        .filter((entry) => Boolean(entry[1]))
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
        .join('&');
    return params ? `${TRACKER_BASE_URL}?${params}` : TRACKER_BASE_URL;
}
