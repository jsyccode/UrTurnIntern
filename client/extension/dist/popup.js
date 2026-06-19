"use strict";
let extractedData = null;
const statusElement = requireElement('status');
const errorElement = requireElement('error');
const trackButton = requireElement('trackButton');
document.addEventListener('DOMContentLoaded', () => {
    trackButton.addEventListener('click', handleTrackClick);
    void extractFromActiveTab();
});
async function extractFromActiveTab() {
    setStatus('Extracting...');
    setError(null);
    trackButton.disabled = true;
    try {
        const tab = await getActiveTab();
        if (!tab.id || !tab.url)
            throw new Error('No active tab found.');
        await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['dist/contentScript.js'],
        });
        const response = await sendTabMessage(tab.id, { type: 'EXTRACT_JOB' });
        if (!response.ok)
            throw new Error(response.error || 'Extraction failed.');
        extractedData = response.data;
        renderFields(extractedData);
        renderStatus(extractedData);
        trackButton.disabled = false;
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to extract this page.';
        setStatus('Error');
        setError(message);
    }
}
async function handleTrackClick() {
    if (!extractedData)
        return;
    trackButton.disabled = true;
    setError(null);
    try {
        const response = await sendRuntimeMessage({
            type: 'OPEN_TRACKER',
            payload: { data: extractedData },
        });
        if (!response.ok)
            throw new Error(response.error || 'Unable to open tracker.');
        window.close();
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to open tracker.';
        setStatus('Error');
        setError(message);
        trackButton.disabled = false;
    }
}
function renderStatus(data) {
    const fieldCount = countFields(data);
    if (fieldCount === 1 && data.url) {
        setStatus('Only URL available');
        return;
    }
    setStatus(`Found: ${fieldCount} fields`);
}
function renderFields(data) {
    setField('company', data.company);
    setField('role', data.role);
    setField('platform', data.platform);
    setField('url', data.url);
    setField('deadline', data.deadline);
    setField('jobDescription', data.jobDescription);
}
function countFields(data) {
    return [data.company, data.role, data.platform, data.url, data.deadline, data.jobDescription].filter(Boolean).length;
}
function setField(id, value) {
    const element = requireElement(id);
    element.textContent = value || '-';
    element.classList.toggle('empty', !value);
}
function setStatus(message) {
    statusElement.textContent = message;
}
function setError(message) {
    if (!message) {
        errorElement.hidden = true;
        errorElement.textContent = '';
        return;
    }
    errorElement.hidden = false;
    errorElement.textContent = message;
}
function getActiveTab() {
    return new Promise((resolve, reject) => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            const error = chrome.runtime.lastError;
            if (error) {
                reject(new Error(error.message));
                return;
            }
            const tab = tabs[0];
            if (!tab) {
                reject(new Error('No active tab found.'));
                return;
            }
            resolve(tab);
        });
    });
}
function sendTabMessage(tabId, message) {
    return new Promise((resolve, reject) => {
        chrome.tabs.sendMessage(tabId, message, (response) => {
            const error = chrome.runtime.lastError;
            if (error) {
                reject(new Error(error.message));
                return;
            }
            resolve(response);
        });
    });
}
function sendRuntimeMessage(message) {
    return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage(message, (response) => {
            const error = chrome.runtime.lastError;
            if (error) {
                reject(new Error(error.message));
                return;
            }
            resolve(response);
        });
    });
}
function requireElement(id) {
    const element = document.getElementById(id);
    if (!element)
        throw new Error(`Missing #${id}`);
    return element;
}
