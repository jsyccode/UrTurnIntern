"use strict";
(() => {
    const contentWindow = window;
    if (contentWindow.internshipTrackerExtractorLoaded)
        return;
    contentWindow.internshipTrackerExtractorLoaded = true;
    const EXTRACTION_RETRIES = 5;
    const EXTRACTION_RETRY_DELAY_MS = 500;
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (message.type !== 'EXTRACT_JOB')
            return false;
        extractWithRetries()
            .then((data) => sendResponse({ ok: true, data }))
            .catch((error) => {
            const message = error instanceof Error ? error.message : 'Extraction failed';
            sendResponse({ ok: false, error: message });
        });
        return true;
    });
    async function extractWithRetries() {
        for (let attempt = 0; attempt < EXTRACTION_RETRIES; attempt += 1) {
            if (attempt > 0) {
                await waitForPageMutationOrTimeout(EXTRACTION_RETRY_DELAY_MS);
            }
            const data = extractJobData();
            if (hasExtractedFieldBeyondUrl(data))
                return data;
        }
        return extractJobData();
    }
    function extractJobData() {
        const structuredData = extractStructuredJobData();
        const platformData = extractPlatformJobData();
        const metadataData = extractMetadataJobData();
        const role = structuredData.role ?? platformData.role ?? metadataData.role;
        return compactJobData({
            company: structuredData.company ?? platformData.company ?? metadataData.company,
            role: getFinalRole(role, platformData.role),
            platform: detectPlatform(window.location),
            url: window.location.href,
            deadline: structuredData.deadline ?? platformData.deadline ?? metadataData.deadline,
            jobDescription: structuredData.jobDescription ?? platformData.jobDescription ?? metadataData.jobDescription,
        });
    }
    function extractStructuredJobData() {
        const jobPosting = findStructuredJobPosting();
        return compactJobData({
            company: readOrganizationName(jobPosting?.hiringOrganization),
            role: readTextValue(jobPosting?.title),
            platform: null,
            url: readTextValue(jobPosting?.url),
            deadline: normalizeDeadline(readTextValue(jobPosting?.validThrough)),
            jobDescription: textFromHtml(readTextValue(jobPosting?.description)),
        });
    }
    function findStructuredJobPosting() {
        const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
        for (const script of scripts) {
            const parsed = parseJson(script.textContent);
            const posting = findJobPostingInJson(parsed);
            if (posting)
                return posting;
        }
        return null;
    }
    function findJobPostingInJson(value) {
        if (!value)
            return null;
        if (Array.isArray(value)) {
            for (const item of value) {
                const posting = findJobPostingInJson(item);
                if (posting)
                    return posting;
            }
            return null;
        }
        if (typeof value !== 'object')
            return null;
        const record = value;
        if (isJobPostingType(record['@type']))
            return record;
        const graph = record['@graph'];
        if (Array.isArray(graph)) {
            for (const item of graph) {
                const posting = findJobPostingInJson(item);
                if (posting)
                    return posting;
            }
        }
        return null;
    }
    function isJobPostingType(value) {
        if (typeof value === 'string')
            return value.toLowerCase() === 'jobposting';
        if (Array.isArray(value)) {
            return value.some((item) => typeof item === 'string' && item.toLowerCase() === 'jobposting');
        }
        return false;
    }
    function extractPlatformJobData() {
        const hostname = window.location.hostname.toLowerCase();
        if (hostname.endsWith('linkedin.com'))
            return extractLinkedIn();
        if (hostname.endsWith('jobstreet.com'))
            return extractJobStreet();
        if (hostname.endsWith('mycareersfuture.gov.sg'))
            return extractMyCareersFuture();
        if (hostname.endsWith('indeed.com'))
            return extractIndeed();
        if (hostname.endsWith('internsg.com'))
            return extractInternSg();
        if (hostname === 'boards.greenhouse.io')
            return extractGreenhouse();
        if (hostname === 'jobs.lever.co')
            return extractLever();
        if (hostname === 'jobs.ashbyhq.com')
            return extractAshby();
        if (hostname.endsWith('workdayjobs.com'))
            return extractWorkday();
        if (hostname === 'careers.google.com' || isGoogleCareersUrl(window.location))
            return extractGoogleCareers();
        return emptyJobData();
    }
    function extractLinkedIn() {
        return compactJobData({
            company: textFromSelector('.job-details-jobs-unified-top-card__company-name a, .job-details-jobs-unified-top-card__company-name'),
            role: textFromSelector('.job-details-jobs-unified-top-card__job-title, .top-card-layout__title'),
            platform: null,
            url: null,
            jobDescription: textFromSelector('#job-details, .jobs-description__content, .show-more-less-html__markup'),
        });
    }
    function extractGoogleCareers() {
        return compactJobData({
            company: textFromMeta('og:site_name'),
            role: textFromSelector('[data-job-title], .gc-card__title'),
            platform: null,
            url: null,
            jobDescription: textFromSelector('[data-job-description], .gc-job-detail__section'),
        });
    }
    function extractGreenhouse() {
        return compactJobData({
            company: textFromSelector('.company-name'),
            role: textFromSelector('.app-title'),
            platform: null,
            url: null,
            jobDescription: textFromSelector('#content, .job__description'),
        });
    }
    function extractLever() {
        return compactJobData({
            company: textFromSelector('.main-header-logo img', 'alt'),
            role: textFromSelector('.posting-headline h2'),
            platform: null,
            url: null,
            jobDescription: textFromSelector('.section-wrapper.page-full-width, .posting-page .content'),
        });
    }
    function extractAshby() {
        return compactJobData({
            company: textFromSelector('[data-testid="company-name"], .ashby-job-posting-header-company-name'),
            role: textFromSelector('[data-testid="job-title"], .ashby-job-posting-heading'),
            platform: null,
            url: null,
            jobDescription: textFromSelector('[data-testid="job-description"], .ashby-job-posting-description'),
        });
    }
    function extractWorkday() {
        return compactJobData({
            company: textFromSelector('[data-automation-id="jobPostingCompany"]'),
            role: textFromSelector('[data-automation-id="jobPostingHeader"]'),
            platform: null,
            url: null,
            jobDescription: textFromSelector('[data-automation-id="jobPostingDescription"]'),
        });
    }
    function extractJobStreet() {
        return compactJobData({
            company: textFromSelector('[data-automation="advertiser-name"]'),
            role: textFromSelector('[data-automation="job-detail-title"]'),
            platform: null,
            url: null,
            jobDescription: textFromSelector('[data-automation="jobAdDetails"]'),
        });
    }
    function extractMyCareersFuture() {
        return compactJobData({
            company: textFromSelector('[data-testid="company-name"], [data-cy="company-name"]'),
            role: textFromSelector('[data-testid="job-title"], [data-cy="job-title"]'),
            platform: null,
            url: null,
            deadline: extractMyCareersFutureClosingDate(),
            jobDescription: textFromSelector('[data-testid="job-description"], [data-cy="job-description"]'),
        });
    }
    function extractIndeed() {
        return compactJobData({
            company: textFromSelector('[data-testid="inlineHeader-companyName"], [data-company-name="true"]'),
            role: textFromSelector('[data-testid="jobsearch-JobInfoHeader-title"] span')
                ?? textFromSelector('[data-testid="jobsearch-JobInfoHeader-title"]'),
            platform: null,
            url: null,
            jobDescription: textFromSelector('#jobDescriptionText'),
        });
    }
    function extractInternSg() {
        return compactJobData({
            company: null,
            role: textFromInternSgDetail('Designation'),
            platform: null,
            url: null,
            jobDescription: textFromInternSgDetail('Job Description'),
        });
    }
    function getFinalRole(role, platformRole) {
        if (isInternSgUrl(window.location))
            return platformRole ?? role;
        if (isIndeedUrl(window.location))
            return removeIndeedJobPostSuffix(role);
        return role;
    }
    function isIndeedUrl(location) {
        return location.hostname.toLowerCase().endsWith('indeed.com');
    }
    function isInternSgUrl(location) {
        return location.hostname.toLowerCase().endsWith('internsg.com');
    }
    function removeIndeedJobPostSuffix(role) {
        if (!role)
            return null;
        const suffix = ' - job post';
        return role.toLowerCase().endsWith(suffix)
            ? role.slice(0, -suffix.length).trim()
            : role;
    }
    function textFromInternSgDetail(label) {
        const rows = Array.from(document.querySelectorAll('main article .ast-row'));
        const row = rows.find((element) => (element.querySelector('.font-weight-bold')?.innerText.trim() === label));
        return normalizeText(row?.querySelector('.ast-col-md-10')?.innerText);
    }
    function extractMetadataJobData() {
        return compactJobData({
            company: textFromMeta('job:company'),
            role: textFromMeta('job:title'),
            platform: null,
            url: textFromMeta('og:url'),
            deadline: normalizeDeadline(textFromMeta('job:valid_through')),
            jobDescription: textFromMeta('description') ?? textFromMeta('og:description'),
        });
    }
    function detectPlatform(location) {
        const hostname = location.hostname.toLowerCase();
        if (hostname.endsWith('linkedin.com'))
            return 'LinkedIn';
        if (hostname.endsWith('jobstreet.com'))
            return 'JobStreet';
        if (hostname.endsWith('mycareersfuture.gov.sg'))
            return 'MyCareersFuture';
        if (hostname.endsWith('indeed.com'))
            return 'Indeed';
        if (hostname === 'boards.greenhouse.io')
            return 'Company Portal';
        if (hostname === 'jobs.lever.co')
            return 'Company Portal';
        if (hostname === 'jobs.ashbyhq.com')
            return 'Company Portal';
        if (hostname.endsWith('workdayjobs.com'))
            return 'Company Portal';
        if (hostname === 'careers.google.com' || isGoogleCareersUrl(location))
            return 'Company Portal';
        return 'Other';
    }
    function isGoogleCareersUrl(location) {
        return location.hostname.endsWith('google.com') && location.pathname.startsWith('/about/careers');
    }
    function readOrganizationName(value) {
        if (!value)
            return null;
        if (typeof value === 'string')
            return normalizeText(value);
        if (Array.isArray(value))
            return readOrganizationName(value[0]);
        if (typeof value === 'object')
            return readTextValue(value.name);
        return null;
    }
    function readTextValue(value) {
        if (typeof value === 'string')
            return normalizeText(value);
        if (Array.isArray(value))
            return readTextValue(value[0]);
        return null;
    }
    function textFromSelector(selector, attribute) {
        const element = document.querySelector(selector);
        if (!element)
            return null;
        if (attribute) {
            return normalizeText(element.getAttribute(attribute));
        }
        return normalizeText(element.innerText || element.textContent);
    }
    function textFromMeta(name) {
        const selector = `meta[property="${cssEscape(name)}"], meta[name="${cssEscape(name)}"]`;
        const element = document.querySelector(selector);
        return normalizeText(element?.content);
    }
    function textFromHtml(value) {
        if (!value)
            return null;
        const template = document.createElement('template');
        template.innerHTML = value;
        return normalizeText(template.content.textContent || value);
    }
    function compactJobData(data) {
        return {
            company: normalizeText(data.company),
            role: normalizeText(data.role),
            platform: data.platform ?? null,
            url: normalizeText(data.url),
            deadline: normalizeDeadline(data.deadline),
            jobDescription: normalizeText(data.jobDescription),
        };
    }
    function emptyJobData() {
        return {
            company: null,
            role: null,
            platform: null,
            url: null,
            deadline: null,
            jobDescription: null,
        };
    }
    function hasExtractedFieldBeyondUrl(data) {
        return Boolean(data.company || data.role || data.platform || data.deadline || data.jobDescription);
    }
    function normalizeText(value) {
        const normalized = value?.replace(/\s+/g, ' ').trim();
        return normalized ? normalized : null;
    }
    function extractMyCareersFutureClosingDate() {
        const pageText = normalizeText(document.body.innerText || document.body.textContent);
        const match = pageText?.match(/\bClosing\s+on\s+(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})\b/i);
        if (!match)
            return null;
        return datePartsToDateKey(match[1], match[2], match[3]);
    }
    function normalizeDeadline(value) {
        const text = normalizeText(value);
        if (!text)
            return null;
        const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (isoMatch)
            return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
        const closingMatch = text.match(/\b(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})\b/);
        if (closingMatch)
            return datePartsToDateKey(closingMatch[1], closingMatch[2], closingMatch[3]);
        return null;
    }
    function datePartsToDateKey(dayValue, monthValue, yearValue) {
        const month = monthNameToNumber(monthValue);
        if (!month)
            return null;
        const day = Number(dayValue);
        const year = Number(yearValue);
        if (!Number.isInteger(day) || !Number.isInteger(year) || day < 1 || day > 31)
            return null;
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    function monthNameToNumber(value) {
        const normalized = value.slice(0, 3).toLowerCase();
        const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
        const index = months.indexOf(normalized);
        return index === -1 ? null : index + 1;
    }
    function parseJson(value) {
        if (!value)
            return null;
        try {
            return JSON.parse(value);
        }
        catch {
            return null;
        }
    }
    function waitForPageMutationOrTimeout(timeoutMs) {
        return new Promise((resolve) => {
            let settled = false;
            const observer = new MutationObserver(() => {
                if (settled)
                    return;
                settled = true;
                observer.disconnect();
                window.setTimeout(resolve, 50);
            });
            observer.observe(document.documentElement, {
                childList: true,
                subtree: true,
                characterData: true,
            });
            window.setTimeout(() => {
                if (settled)
                    return;
                settled = true;
                observer.disconnect();
                resolve();
            }, timeoutMs);
        });
    }
    function cssEscape(value) {
        if ('CSS' in window && typeof CSS.escape === 'function')
            return CSS.escape(value);
        return value.replace(/"/g, '\\"');
    }
})();
