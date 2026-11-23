// Site-wide breaking news popup and navbar strip
(function () {
    const SESSION_POPUP_KEY = 'nrcga_breaking_news_popup_shown';
    const POPUP_HTML = `
        <div id="breaking-news-popup" class="breaking-news-popup">
            <div class="breaking-news-card">
                <button type="button" id="close-popup" class="breaking-news-close">&times;</button>
                <div class="breaking-news-media" id="popup-image-container"></div>
                <div class="breaking-news-copy">
                    <div class="breaking-news-copy-scroll">
                        <h2 id="popup-title" class="breaking-news-title">Breaking News!</h2>
                        <p id="popup-content" class="breaking-news-body"></p>
                        <div id="popup-news-nav" class="breaking-news-nav" hidden>
                            <button type="button" id="popup-news-prev" class="btn btn-outline btn-sm" aria-label="Previous announcement">Previous</button>
                            <span id="popup-news-counter" class="breaking-news-counter">1 of 1</span>
                            <button type="button" id="popup-news-next" class="btn btn-outline btn-sm" aria-label="Next announcement">Next</button>
                        </div>
                    </div>
                    <div class="breaking-news-actions">
                        <button id="popup-read-more" class="btn btn-primary" style="display: none;">See More</button>
                        <a id="popup-past-news" href="archive.html?type=historical-document" class="btn btn-outline">Past News</a>
                        <button id="popup-dismiss" class="btn btn-outline">Dismiss</button>
                    </div>
                    <label class="breaking-news-dismiss-again">
                        <input type="checkbox" id="dont-show-again">
                        <span>Don't show this again</span>
                    </label>
                </div>
            </div>
        </div>
    `;

    let breakingNewsItems = [];
    let breakingNewsIndex = 0;
    let chromeResizeBound = false;

    function pickField(raw, name) {
        if (typeof pickCsvField === 'function') {
            return pickCsvField(raw, name);
        }
        if (!raw || typeof raw !== 'object') return '';
        const val = raw[name];
        return val == null ? '' : String(val);
    }

    function isSafeHttpUrl(value) {
        if (window.NRCGA_safeDom && window.NRCGA_safeDom.isSafeHttpUrl) {
            return window.NRCGA_safeDom.isSafeHttpUrl(value);
        }
        try {
            const url = new URL(String(value || '').trim());
            return url.protocol === 'http:' || url.protocol === 'https:';
        } catch {
            return false;
        }
    }

    function updateSiteChromeHeight() {
        const chrome = document.querySelector('.site-chrome');
        if (!chrome) return;
        document.documentElement.style.setProperty('--site-chrome-height', `${chrome.offsetHeight}px`);
    }

    function ensurePopup() {
        let popup = document.getElementById('breaking-news-popup');
        if (!popup) {
            document.body.insertAdjacentHTML('beforeend', POPUP_HTML);
            popup = document.getElementById('breaking-news-popup');
        }
        return popup;
    }

    function normalizeBreakingNewsItem(raw) {
        const activeStr = pickField(raw, 'active').toLowerCase();
        const id = pickField(raw, 'id') || pickField(raw, 'storage_key') || '';
        return {
            id: id || undefined,
            active: raw.active === true || activeStr === 'true' || activeStr === '1',
            title: pickField(raw, 'title'),
            content: pickField(raw, 'content'),
            image_url: pickField(raw, 'image_url'),
            read_more_url: pickField(raw, 'read_more_url'),
            storage_key: pickField(raw, 'storage_key')
        };
    }

    function normalizeBreakingNewsResponse(data) {
        if (!data) return [];
        if (Array.isArray(data.items)) {
            return data.items.map((item, index) => normalizeBreakingNewsItem({ ...item, id: item.id || `item-${index + 1}` }));
        }
        if (Array.isArray(data)) {
            return data.map((item, index) => normalizeBreakingNewsItem({ ...item, id: item.id || `item-${index + 1}` }));
        }
        if (data.title || data.content || data.active !== undefined) {
            return [normalizeBreakingNewsItem(data)];
        }
        return [];
    }

    function isBreakingNewsDismissed(item) {
        const storageKey = item.storage_key || 'nrcga_breaking_news_dismissed';
        return localStorage.getItem(storageKey) === 'true';
    }

    function getVisibleBreakingNewsItems(items) {
        return items.filter((item) => item.active !== false && !isBreakingNewsDismissed(item));
    }

    function updateBreakingNewsNav() {
        const nav = document.getElementById('popup-news-nav');
        const counter = document.getElementById('popup-news-counter');
        const prevBtn = document.getElementById('popup-news-prev');
        const nextBtn = document.getElementById('popup-news-next');
        const total = breakingNewsItems.length;
        const showNav = total > 1;

        if (nav) nav.hidden = !showNav;
        if (counter) counter.textContent = `${breakingNewsIndex + 1} of ${total}`;
        if (prevBtn) prevBtn.disabled = breakingNewsIndex <= 0;
        if (nextBtn) nextBtn.disabled = breakingNewsIndex >= total - 1;
    }

    function prefersReducedMotion() {
        return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function itemHeadline(item) {
        return (item && item.title) || 'Breaking News!';
    }

    function appendTickerItem(track, item, index) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'breaking-news-banner-item';
        button.textContent = itemHeadline(item);
        button.setAttribute('aria-label', `Open breaking news: ${itemHeadline(item)}`);
        button.addEventListener('click', () => {
            breakingNewsIndex = index;
            openPopup();
        });
        track.appendChild(button);
    }

    function appendTickerSeparator(track) {
        const sep = document.createElement('span');
        sep.className = 'breaking-news-banner-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '•';
        track.appendChild(sep);
    }

    function updateBanner() {
        const banner = document.getElementById('breaking-news-banner');
        const track = document.getElementById('breaking-news-banner-track');

        if (!banner) return;

        if (!breakingNewsItems.length) {
            banner.hidden = true;
            banner.classList.remove('breaking-news-banner--ticker', 'breaking-news-banner--static-multi');
            document.body.classList.remove('breaking-news-banner-visible');
            if (track) track.replaceChildren();
            updateSiteChromeHeight();
            return;
        }

        if (track) {
            track.replaceChildren();
            const useTicker = breakingNewsItems.length > 1 && !prefersReducedMotion();
            const copies = useTicker ? 2 : 1;
            const charCount = breakingNewsItems.reduce((sum, item) => sum + itemHeadline(item).length, 0);

            for (let copy = 0; copy < copies; copy += 1) {
                breakingNewsItems.forEach((item, index) => {
                    if (track.childElementCount > 0) {
                        appendTickerSeparator(track);
                    }
                    appendTickerItem(track, item, index);
                });
            }

            banner.classList.toggle('breaking-news-banner--ticker', useTicker);
            banner.classList.toggle('breaking-news-banner--static-multi', breakingNewsItems.length > 1 && !useTicker);
            if (useTicker) {
                const duration = Math.max(16, Math.min(72, charCount * 0.7));
                track.style.setProperty('--ticker-duration', `${duration}s`);
            } else {
                track.style.removeProperty('--ticker-duration');
            }
        }

        banner.hidden = false;
        document.body.classList.add('breaking-news-banner-visible');
        updateSiteChromeHeight();
    }

    function renderBreakingNewsItem(index) {
        const breakingNews = breakingNewsItems[index];
        if (!breakingNews) return;

        breakingNewsIndex = index;

        const titleEl = document.getElementById('popup-title');
        const contentEl = document.getElementById('popup-content');
        const imageContainer = document.getElementById('popup-image-container');
        const readMoreBtn = document.getElementById('popup-read-more');
        const dontShowCheckbox = document.getElementById('dont-show-again');

        if (titleEl) titleEl.textContent = breakingNews.title || 'Breaking News!';
        if (contentEl) contentEl.textContent = breakingNews.content || '';
        if (dontShowCheckbox) dontShowCheckbox.checked = false;

        if (imageContainer) {
            imageContainer.replaceChildren();
            if (breakingNews.image_url) {
                const img = document.createElement('img');
                img.className = 'breaking-news-flyer';
                img.src = breakingNews.image_url;
                img.alt = breakingNews.title || 'Breaking news image';
                imageContainer.appendChild(img);
            }
        }

        const card = document.querySelector('#breaking-news-popup .breaking-news-card');
        if (card) {
            card.classList.toggle('breaking-news-card--no-image', !breakingNews.image_url);
        }

        if (readMoreBtn) {
            if (breakingNews.read_more_url && isSafeHttpUrl(breakingNews.read_more_url)) {
                readMoreBtn.style.display = 'inline-block';
                readMoreBtn.onclick = () => {
                    window.location.href = breakingNews.read_more_url;
                };
            } else {
                readMoreBtn.style.display = 'none';
                readMoreBtn.onclick = null;
            }
        }

        updateBreakingNewsNav();
    }

    function showBreakingNewsItem(index) {
        if (index < 0 || index >= breakingNewsItems.length) return;
        renderBreakingNewsItem(index);
    }

    function openPopup() {
        const popup = document.getElementById('breaking-news-popup');
        if (!popup || breakingNewsItems.length === 0) return;
        renderBreakingNewsItem(breakingNewsIndex);
        popup.style.display = 'flex';
        try {
            sessionStorage.setItem(SESSION_POPUP_KEY, 'true');
        } catch {
            /* ignore */
        }
    }

    function closePopup() {
        const popup = document.getElementById('breaking-news-popup');
        if (popup) popup.style.display = 'none';
        try {
            sessionStorage.setItem(SESSION_POPUP_KEY, 'true');
        } catch {
            /* ignore */
        }
    }

    function dismissCurrent() {
        const dontShowCheckbox = document.getElementById('dont-show-again');
        const current = breakingNewsItems[breakingNewsIndex];
        if (dontShowCheckbox && dontShowCheckbox.checked && current) {
            const storageKey = current.storage_key || 'nrcga_breaking_news_dismissed';
            localStorage.setItem(storageKey, 'true');
            breakingNewsItems.splice(breakingNewsIndex, 1);
            if (breakingNewsIndex >= breakingNewsItems.length) {
                breakingNewsIndex = Math.max(0, breakingNewsItems.length - 1);
            }
            updateBanner();
        }
        closePopup();
    }

    function csvParserSrc() {
        const current = document.querySelector('script[data-nrcga-breaking-news], script[src*="breaking-news.js"]');
        if (current && current.src) {
            return current.src.replace(/breaking-news\.js(\?.*)?$/, 'csv-parser.js$1');
        }
        return 'js/csv-parser.js';
    }

    function ensureCsvLoader() {
        if (typeof loadCSV === 'function') return Promise.resolve(true);
        return new Promise((resolve) => {
            const script = document.createElement('script');
            script.src = csvParserSrc();
            script.onload = () => resolve(typeof loadCSV === 'function');
            script.onerror = () => resolve(false);
            document.head.appendChild(script);
        });
    }

    async function fetchBreakingNewsItems() {
        let allItems = null;
        if (window.NRCGA_API) {
            try {
                const apiNews = await window.NRCGA_API.get('/breaking-news');
                allItems = normalizeBreakingNewsResponse(apiNews);
            } catch (e) {
                console.warn('Breaking news API unavailable, falling back to CSV', e);
            }
        }
        if (!allItems || allItems.length === 0) {
            const canLoadCsv = await ensureCsvLoader();
            if (canLoadCsv) {
                const csvRows = await loadCSV('data/front-page-breaking-news.csv');
                allItems = csvRows.map((row, index) =>
                    normalizeBreakingNewsItem({ ...row, id: pickField(row, 'storage_key') || `csv-${index + 1}` })
                );
            }
        }
        return allItems || [];
    }

    async function loadBreakingNews() {
        try {
            const allItems = await fetchBreakingNewsItems();
            if (allItems.length === 0) {
                return;
            }

            breakingNewsItems = getVisibleBreakingNewsItems(allItems);
            if (breakingNewsItems.length === 0) {
                return;
            }

            const popup = ensurePopup();
            if (!popup) return;

            renderBreakingNewsItem(0);
            updateBanner();

            const closeBtn = document.getElementById('close-popup');
            const dismissBtn = document.getElementById('popup-dismiss');
            const prevBtn = document.getElementById('popup-news-prev');
            const nextBtn = document.getElementById('popup-news-next');

            if (closeBtn) closeBtn.onclick = closePopup;
            if (dismissBtn) dismissBtn.onclick = dismissCurrent;
            if (prevBtn) prevBtn.onclick = () => showBreakingNewsItem(breakingNewsIndex - 1);
            if (nextBtn) nextBtn.onclick = () => showBreakingNewsItem(breakingNewsIndex + 1);

            if (!chromeResizeBound) {
                chromeResizeBound = true;
                window.addEventListener('resize', updateSiteChromeHeight);
                if (window.matchMedia) {
                    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
                    const onMotionChange = () => updateBanner();
                    if (motionQuery.addEventListener) {
                        motionQuery.addEventListener('change', onMotionChange);
                    } else if (motionQuery.addListener) {
                        motionQuery.addListener(onMotionChange);
                    }
                }
            }

            let alreadyShown = false;
            try {
                alreadyShown = sessionStorage.getItem(SESSION_POPUP_KEY) === 'true';
            } catch {
                alreadyShown = false;
            }
            if (!alreadyShown) {
                openPopup();
            }
        } catch (error) {
            console.error('Error loading breaking news:', error);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', loadBreakingNews);
    } else {
        loadBreakingNews();
    }
})();
