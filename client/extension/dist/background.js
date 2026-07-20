"use strict";
const TRACKER_BASE_URL = 'https://internship-tracker-green-seven.vercel.app/';
const TRACKER_TAB_URL_PATTERN = `${TRACKER_BASE_URL}*`;
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type !== 'OPEN_TRACKER')
        return false;
    const payload = message.payload;
    const url = buildTrackerUrl(payload.data);
    openOrReuseTrackerTab(url, sendResponse);
    return true;
});
function openOrReuseTrackerTab(url, sendResponse) {
    chrome.tabs.query({ url: TRACKER_TAB_URL_PATTERN }, (tabs) => {
        const queryError = chrome.runtime.lastError;
        if (queryError) {
            sendResponse({ ok: false, error: queryError.message });
            return;
        }
        const existingTab = tabs.find((tab) => typeof tab.id === 'number');
        if (!existingTab?.id) {
            createTrackerTab(url, sendResponse);
            return;
        }
        chrome.tabs.update(existingTab.id, { url, active: true }, (tab) => {
            const updateError = chrome.runtime.lastError;
            if (updateError) {
                sendResponse({ ok: false, error: updateError.message });
                return;
            }
            if (typeof tab?.windowId !== 'number') {
                sendResponse({ ok: true, url });
                return;
            }
            chrome.windows.update(tab.windowId, { focused: true }, () => {
                const windowError = chrome.runtime.lastError;
                if (windowError) {
                    sendResponse({ ok: false, error: windowError.message });
                    return;
                }
                sendResponse({ ok: true, url });
            });
        });
    });
}
function createTrackerTab(url, sendResponse) {
    chrome.tabs.create({ url }, () => {
        const error = chrome.runtime.lastError;
        if (error) {
            sendResponse({ ok: false, error: error.message });
            return;
        }
        sendResponse({ ok: true, url });
    });
}
function buildTrackerUrl(data) {
    const params = [
        ['company', data.company],
        ['role', data.role],
        ['platform', data.platform],
        ['url', data.url],
        ['deadline', data.deadline],
        ['jobDescription', data.jobDescription],
    ]
        .filter((entry) => Boolean(entry[1]))
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
        .join('&');
    return params ? `${TRACKER_BASE_URL}?${params}` : TRACKER_BASE_URL;
}
