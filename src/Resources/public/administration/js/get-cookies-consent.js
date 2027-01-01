(function () {
    'use strict';

    var API_BASE = 'https://getcookies.co';
    var TWIG_SNIPPET = "{% sw_include '@GetCookiesConsent/storefront/component/getcookies/declaration.html.twig' %}";
    var VALID_POSITIONS = [
        'bottom-left',
        'bottom-right',
        'bottom-center',
        'bottom-bar',
        'top-left',
        'top-right',
        'top-center',
        'top-bar',
        'center',
        'center-modal'
    ];

    var SAMPLE_COOKIES = [
        { name: 'session-', domain: 'your-store.com', category_label: 'Necessary', duration: 'Session', description: 'Preserves Shopware storefront session and cart state.', visible: true },
        { name: 'sw-currency', domain: 'your-store.com', category_label: 'Necessary', duration: 'Session', description: 'Stores the visitor currency selection.', visible: true },
        { name: '_ga', domain: '.your-store.com', category_label: 'Analytics', duration: '2 years', description: 'Used by Google Analytics to distinguish unique visitors.', visible: true },
        { name: '_fbp', domain: '.your-store.com', category_label: 'Marketing', duration: '90 days', description: 'Used by Meta to measure ad performance.', visible: false }
    ];

    function esc(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function extractUuid(raw) {
        var m = String(raw || '').trim().match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
        return m ? m[0].toLowerCase() : '';
    }

    function normalizeHex(val, fallback) {
        var s = String(val || '').trim();
        return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : fallback;
    }

    function cookieKey(c) {
        if (c && c.visibility_key) return String(c.visibility_key);
        return String((c && c.name) || '') + '|' + String((c && c.domain) || '');
    }

    function copyText(text, btn) {
        var orig = btn.textContent;
        function done() {
            btn.textContent = 'Copied!';
            setTimeout(function () { btn.textContent = orig; }, 1600);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(function () {
                fallbackCopy(text);
                done();
            });
        } else {
            fallbackCopy(text);
            done();
        }
    }

    function fallbackCopy(text) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
    }

    function apiFetch(url, options, token) {
        var headers = { 'Content-Type': 'application/json' };
        if (token) {
            headers['Authorization'] = 'Bearer ' + token;
        }
        var opts = Object.assign({ method: 'GET', headers: headers }, options || {});
        if (options && options.headers) {
            opts.headers = Object.assign({}, headers, options.headers);
        }
        return fetch(url, opts).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (data) {
                if (!res.ok) {
                    var msg = (data && (data.detail || data.message || data.error)) || ('HTTP ' + res.status);
                    throw new Error(msg);
                }
                return data;
            });
        });
    }

    function setInputVal(name, val) {
        var inp = document.querySelector('input[name="' + name + '"]');
        if (!inp) return;
        inp.value = val;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function readConfigValues() {
        var domInp = document.querySelector('input[name="GetCookiesConsent.config.domainId"]');
        var tokInp = document.querySelector('input[name="GetCookiesConsent.config.pluginToken"]');
        var dom = domInp ? extractUuid(domInp.value) : '';
        var tok = tokInp ? tokInp.value.trim() : '';

        if ((dom && tok) || !window.Shopware || !Shopware.Service) {
            return Promise.resolve({ domainId: dom, pluginToken: tok });
        }

        try {
            var sysCfg = Shopware.Service('systemConfigApiService');
            if (sysCfg && typeof sysCfg.getValues === 'function') {
                return sysCfg.getValues('GetCookiesConsent.config').then(function (vals) {
                    var cfg = vals || {};
                    return {
                        domainId: dom || extractUuid(cfg['GetCookiesConsent.config.domainId']),
                        pluginToken: tok || String(cfg['GetCookiesConsent.config.pluginToken'] || '').trim()
                    };
                }).catch(function () {
                    return { domainId: dom, pluginToken: tok };
                });
            }
        } catch (e) {}

        return Promise.resolve({ domainId: dom, pluginToken: tok });
    }

    function saveShopwareConfig(patch) {
        if (!window.Shopware || !Shopware.Service) return Promise.resolve();
        try {
            var sysCfg = Shopware.Service('systemConfigApiService');
            if (sysCfg && typeof sysCfg.saveValues === 'function') {
                return sysCfg.saveValues(patch).catch(function () {});
            }
        } catch (e) {}
        return Promise.resolve();
    }

    function generateConnectState() {
        if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
            var bytes = new Uint8Array(16);
            window.crypto.getRandomValues(bytes);
            var hex = '';
            for (var i = 0; i < bytes.length; i++) {
                hex += ('0' + bytes[i].toString(16)).slice(-2);
            }
            return hex;
        }
        return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + Date.now().toString(36);
    }

    function mountPaidStudio(root) {
        var siteOrigin = window.location.origin;
        var stateStorageKey = 'getcookies_sw_connect_state';
        var expectedState = (function () {
            try {
                var existing = window.sessionStorage.getItem(stateStorageKey);
                if (existing) return existing;
                var rand = generateConnectState();
                window.sessionStorage.setItem(stateStorageKey, rand);
                return rand;
            } catch (e) {
                return generateConnectState();
            }
        })();

        function rotateConnectState() {
            expectedState = generateConnectState();
            try {
                window.sessionStorage.setItem(stateStorageKey, expectedState);
            } catch (e) {}
        }

        var state = {
            domainId: '',
            token: '',
            loading: true,
            error: '',
            status: null,
            cookies: [],
            filterText: '',
            feedback: { target: '', type: '', text: '' }
        };

        // Check URL callback parameters and scrub them immediately
        try {
            var curUrl = new URL(window.location.href);
            var cbDomain = extractUuid(curUrl.searchParams.get('gc_connected_domain_id'));
            var cbToken = String(curUrl.searchParams.get('gc_plugin_token') || '').trim();
            var cbState = String(curUrl.searchParams.get('gc_state') || '').trim();
            if (curUrl.searchParams.has('gc_plugin_token') || curUrl.searchParams.has('gc_connected_domain_id') || curUrl.searchParams.has('gc_state')) {
                curUrl.searchParams.delete('gc_plugin_token');
                curUrl.searchParams.delete('gc_connected_domain_id');
                curUrl.searchParams.delete('gc_state');
                if (window.history && window.history.replaceState) {
                    window.history.replaceState({}, document.title, curUrl.toString());
                }
            }
            if (cbDomain && cbState && expectedState && cbState === expectedState) {
                rotateConnectState();
                setInputVal('GetCookiesConsent.config.domainId', cbDomain);
                if (cbToken) setInputVal('GetCookiesConsent.config.pluginToken', cbToken);
                var savePatch = { 'GetCookiesConsent.config.domainId': cbDomain, 'GetCookiesConsent.config.enabled': true };
                if (cbToken) savePatch['GetCookiesConsent.config.pluginToken'] = cbToken;
                saveShopwareConfig(savePatch);
            }
        } catch (e) {}

        function buildConnectUrl() {
            var cb = window.location.href.split('#')[0];
            return API_BASE + '/connect-site?platform=shopware&site=' + encodeURIComponent(siteOrigin)
                + '&callback=' + encodeURIComponent(cb)
                + '&state=' + encodeURIComponent(expectedState);
        }

        function setFeedback(target, type, text) {
            state.feedback = { target: target, type: type, text: text };
            render();
        }

        function loadStatus() {
            state.loading = true;
            state.error = '';
            render();

            readConfigValues().then(function (cfg) {
                state.domainId = cfg.domainId;
                state.token = cfg.pluginToken;

                if (!state.domainId) {
                    state.status = null;
                    state.loading = false;
                    render();
                    return;
                }

                return apiFetch(API_BASE + '/api/v1/plugin/domains/' + encodeURIComponent(state.domainId) + '/status', { method: 'GET' }, state.token)
                    .then(function (data) {
                        state.status = data;
                        state.cookies = (data.declaration && Array.isArray(data.declaration.cookies)) ? data.declaration.cookies.slice() : [];
                        state.loading = false;
                        render();
                    });
            }).catch(function (err) {
                state.error = (err && err.message) || 'Unable to load GetCookies status.';
                state.loading = false;
                render();
            });
        }

        function renderFeedback(target) {
            if (!state.feedback.text || state.feedback.target !== target) return '';
            var cls = state.feedback.type === 'error' ? 'gcsw-alert-err' : 'gcsw-alert-ok';
            return '<div class="gcsw-alert ' + cls + '">' + esc(state.feedback.text) + '</div>';
        }

        function renderColorField(id, label, value) {
            return '<div class="gcsw-field">'
                + '<label for="' + id + '">' + esc(label) + '</label>'
                + '<div class="gcsw-color-wrap">'
                + '<input type="color" id="' + id + '" value="' + esc(value) + '" />'
                + '<code class="gcsw-tabular">' + esc(value) + '</code>'
                + '</div>'
                + '</div>';
        }

        function renderLockedPreview(status) {
            var urls = (status && status.urls) || {};
            var upgradeUrl = urls.upgrade || (state.domainId ? API_BASE + '/billing?domain=' + encodeURIComponent(state.domainId) + '&utm_source=cms_plugin' : API_BASE + '/billing?utm_source=cms_plugin');
            var cookies = (status && status.declaration && Array.isArray(status.declaration.cookies) && status.declaration.cookies.length > 0)
                ? status.declaration.cookies
                : SAMPLE_COOKIES;
            var isRealList = !!(status && status.declaration && Array.isArray(status.declaration.cookies) && status.declaration.cookies.length > 0);
            var totalCount = isRealList ? (status.declaration.total_detected_cookies || cookies.length) : cookies.length;

            var cookieRows = cookies.slice(0, 6).map(function (c) {
                return '<label class="gcsw-cookie-row gcsw-locked-row">'
                    + '<input type="checkbox" disabled ' + (c.visible !== false ? 'checked' : '') + ' />'
                    + '<div class="gcsw-cookie-meta">'
                    + '<div class="gcsw-cookie-title"><strong>' + esc(c.name) + '</strong> <span class="gcsw-pill">' + esc(c.category_label || c.category || 'Cookie') + '</span> <span class="gcsw-muted">' + esc(c.domain || '') + '</span></div>'
                    + '<div class="gcsw-muted gcsw-small">' + esc(c.duration || 'Session') + (c.description ? ' — ' + esc(c.description) : '') + '</div>'
                    + '</div></label>';
            }).join('');

            return '<div class="gcsw-card gcsw-preview-card">'
                + '<div class="gcsw-header-row">'
                + '<div>'
                + '<span class="gcsw-badge gcsw-badge-preview">Paid Mode Preview</span>'
                + '<h3 class="gcsw-title">Always-Updated Legal Cookie List on Your Cookie Page</h3>'
                + '<p class="gcsw-subtitle">Automatically publish a live, legally compliant list of active cookies on your Shopware Cookie Policy page—zero manual upkeep, plus 1-click theme matching.</p>'
                + '</div>'
                + '<div class="gcsw-actions-row" style="margin-top:0;">'
                + (!state.domainId ? '<button type="button" id="gcsw-connect-btn" class="gcsw-btn gcsw-btn-primary">Connect to GetCookies (1 click)</button>' : '')
                + '<a href="' + esc(upgradeUrl) + '" target="_blank" rel="noopener noreferrer" class="gcsw-btn gcsw-btn-cta">Activate Paid Mode on GetCookies.co &rarr;</a>'
                + '</div>'
                + '</div>'
                + '<div class="gcsw-grid">'
                + '<div class="gcsw-subcard">'
                + '<div class="gcsw-subcard-head"><span aria-hidden="true">&#128274;</span> <strong>1. Dynamic Cookie Page &amp; Per-Cookie Visibility</strong></div>'
                + '<p class="gcsw-muted gcsw-small">Embed once with <code>' + esc(TWIG_SNIPPET) + '</code>. Choose accordion, table, cards, or flat layout and choose which detected cookies appear publicly.</p>'
                + '<div class="gcsw-count-bar gcsw-tabular">' + (isRealList ? ('Detected on your store: ' + totalCount + ' cookies') : ('Preview: ' + totalCount + ' sample cookies')) + '</div>'
                + '<div class="gcsw-cookie-list gcsw-locked-area">' + cookieRows + '</div>'
                + '</div>'
                + '<div class="gcsw-subcard">'
                + '<div class="gcsw-subcard-head"><span aria-hidden="true">&#128274;</span> <strong>2. 1-Click Match Storefront Design &amp; Styling</strong></div>'
                + '<p class="gcsw-muted gcsw-small">Match your Shopware storefront colors, typography, and corner radius in one click, then adjust layout and colors right inside Shopware Admin.</p>'
                + '<div class="gcsw-locked-area">'
                + '<button type="button" class="gcsw-btn gcsw-btn-secondary" disabled style="margin-bottom:12px;">Match Storefront Design (1 Click)</button>'
                + '<div class="gcsw-swatch-row">'
                + '<span class="gcsw-swatch" style="background:#1976d2;" title="Primary"></span>'
                + '<span class="gcsw-swatch" style="background:#ffffff;" title="Background"></span>'
                + '<span class="gcsw-swatch" style="background:#111827;" title="Text"></span>'
                + '<span class="gcsw-swatch" style="background:#1565c0;" title="Accent"></span>'
                + '<span class="gcsw-muted gcsw-small">Box / Banner / Bar &bull; Position &bull; Radius</span>'
                + '</div>'
                + '</div>'
                + '<div style="margin-top:14px;">'
                + '<a href="' + esc(upgradeUrl) + '" target="_blank" rel="noopener noreferrer" class="gcsw-btn gcsw-btn-cta" style="width:100%;justify-content:center;">Activate Paid Mode on GetCookies.co &rarr;</a>'
                + '</div>'
                + '</div>'
                + '</div>'
                + '</div>';
        }

        function renderPaidStudio(status) {
            var urls = status.urls || {};
            var app = status.appearance || {};
            var decl = status.declaration || {};
            var declSummary = status.declaration_summary || {};
            var tier = String(status.plan_tier || 'starter').toUpperCase();
            var isAuth = Boolean(status.authenticated);

            if (!isAuth) {
                return '<div class="gcsw-card">'
                    + '<div class="gcsw-header-row">'
                    + '<div><span class="gcsw-badge gcsw-badge-paid">Paid Mode Active (' + esc(tier) + ')</span>'
                    + '<h3 class="gcsw-title">Connect Plugin API Token to Unlock In-Admin Controls</h3>'
                    + '<p class="gcsw-subtitle">Your domain has Paid Mode enabled! Connect in 1 click or paste your <code>gcpat_...</code> Plugin API Token into the Plugin API Token field above and save to unlock 1-Click Design Match, Banner Styling, and Cookie Visibility.</p>'
                    + '</div>'
                    + '<div class="gcsw-actions-row" style="margin-top:0;">'
                    + '<button type="button" id="gcsw-connect-btn" class="gcsw-btn gcsw-btn-primary">Connect in 1 Click</button>'
                    + (urls.widget_editor ? '<a href="' + esc(urls.widget_editor) + '" target="_blank" rel="noopener noreferrer" class="gcsw-btn gcsw-btn-secondary">Visual Editor &rarr;</a>' : '')
                    + (urls.declaration_editor ? '<a href="' + esc(urls.declaration_editor) + '" target="_blank" rel="noopener noreferrer" class="gcsw-btn gcsw-btn-secondary">Cookie Declaration &rarr;</a>' : '')
                    + '</div>'
                    + '</div></div>';
            }

            var layoutVal = app.layout || 'box';
            var posVal = app.position || 'bottom-left';
            var radiusVal = app.border_radius != null ? app.border_radius : 8;
            var primaryColor = normalizeHex(app.primary_color, '#1976d2');
            var bgColor = normalizeHex(app.background_color, '#ffffff');
            var textColor = normalizeHex(app.text_color, '#111827');
            var btnColor = normalizeHex(app.button_color || app.primary_color, '#1976d2');
            var btnTextColor = normalizeHex(app.button_text_color, '#ffffff');

            var declLayout = decl.layout || declSummary.layout || 'accordion';
            var filter = state.filterText.trim().toLowerCase();
            var totalCount = state.cookies.length;
            var visibleCount = state.cookies.filter(function (c) { return c.visible !== false; }).length;

            var filteredCookies = state.cookies.filter(function (c) {
                if (!filter) return true;
                var hay = ((c.name || '') + ' ' + (c.domain || '') + ' ' + (c.category_label || c.category || '') + ' ' + (c.provider || '')).toLowerCase();
                return hay.indexOf(filter) !== -1;
            });

            var cookieRowsHtml = filteredCookies.length === 0
                ? '<div class="gcsw-muted gcsw-small" style="padding:12px;">No cookies match your filter. Run a scan on GetCookies.co if your list is empty.</div>'
                : filteredCookies.map(function (c) {
                    var key = cookieKey(c);
                    return '<label class="gcsw-cookie-row">'
                        + '<input type="checkbox" class="gcsw-cookie-cb" data-key="' + esc(key) + '" ' + (c.visible !== false ? 'checked' : '') + ' />'
                        + '<div class="gcsw-cookie-meta">'
                        + '<div class="gcsw-cookie-title"><strong>' + esc(c.name) + '</strong> <span class="gcsw-pill">' + esc(c.category_label || c.category || 'Cookie') + '</span> <span class="gcsw-muted">' + esc(c.domain || '') + '</span></div>'
                        + '<div class="gcsw-muted gcsw-small">' + esc(c.duration || 'Session') + (c.description ? ' — ' + esc(c.description) : '') + '</div>'
                        + '</div></label>';
                }).join('');

            var positionOpts = VALID_POSITIONS.map(function (p) {
                return '<option value="' + esc(p) + '"' + (p === posVal ? ' selected' : '') + '>' + esc(p) + '</option>';
            }).join('');

            var declLayoutOpts = ['accordion', 'table', 'cards', 'flat'].map(function (l) {
                return '<option value="' + esc(l) + '"' + (l === declLayout ? ' selected' : '') + '>' + esc(l.charAt(0).toUpperCase() + l.slice(1)) + '</option>';
            }).join('');

            return '<div class="gcsw-card">'
                + '<div class="gcsw-header-row">'
                + '<div>'
                + '<span class="gcsw-badge gcsw-badge-paid">Paid Mode Active &bull; ' + esc(tier) + '</span>'
                + '<h3 class="gcsw-title">GetCookies Paid Mode Studio</h3>'
                + '<p class="gcsw-subtitle">Automatically publish an <strong>always-updated legal list of active cookies</strong> on your Shopware Cookie Policy page and match your banner to your storefront theme in 1 click.</p>'
                + '</div>'
                + '<button type="button" id="gcsw-refresh-status-btn" class="gcsw-btn gcsw-btn-secondary">Refresh Status</button>'
                + '</div>'
                + '<div class="gcsw-grid">'
                + '<div class="gcsw-subcard">'
                + '<div class="gcsw-subcard-head"><strong>Always-Updated Legal Cookie Page</strong></div>'
                + '<p class="gcsw-muted gcsw-small">Include this Twig snippet in your Shopware privacy / cookie policy template for an auto-updating cookie list:</p>'
                + '<div class="gcsw-snippet-box">'
                + '<code>' + esc(TWIG_SNIPPET) + '</code>'
                + '<button type="button" id="gcsw-copy-snippet-btn" class="gcsw-btn gcsw-btn-secondary gcsw-btn-sm">Copy</button>'
                + '</div>'
                + '<div class="gcsw-row-2" style="margin-top:12px;">'
                + '<div class="gcsw-field"><label for="gcsw-decl-layout">Cookie Page Layout</label><select id="gcsw-decl-layout" class="gcsw-control">' + declLayoutOpts + '</select></div>'
                + '<div class="gcsw-field"><label>Active Cookie Visibility</label><div class="gcsw-count-bar gcsw-tabular" id="gcsw-cookie-counter">Showing ' + visibleCount + ' of ' + totalCount + ' detected cookies</div></div>'
                + '</div>'
                + '<div class="gcsw-toolbar">'
                + '<input type="search" id="gcsw-cookie-filter" class="gcsw-control" placeholder="Filter cookies by name, domain, category..." value="' + esc(state.filterText) + '" />'
                + '<button type="button" id="gcsw-select-all-cookies" class="gcsw-btn gcsw-btn-secondary gcsw-btn-sm">Show All</button>'
                + '<button type="button" id="gcsw-hide-all-cookies" class="gcsw-btn gcsw-btn-secondary gcsw-btn-sm">Hide All</button>'
                + '</div>'
                + '<div class="gcsw-cookie-list" id="gcsw-cookie-list">' + cookieRowsHtml + '</div>'
                + renderFeedback('declaration')
                + '<div class="gcsw-actions-row">'
                + '<button type="button" id="gcsw-save-declaration-btn" class="gcsw-btn gcsw-btn-primary">Save Cookie Page &amp; Visibility</button>'
                + (urls.declaration_editor ? '<a href="' + esc(urls.declaration_editor) + '" target="_blank" rel="noopener noreferrer" class="gcsw-btn gcsw-btn-secondary">Open Cookie Declaration Editor &rarr;</a>' : '')
                + '</div>'
                + '</div>'
                + '<div class="gcsw-subcard">'
                + '<div class="gcsw-subcard-head"><strong>1-Click Design Match &amp; Banner Customizer</strong></div>'
                + '<p class="gcsw-muted gcsw-small">Analyze <code>' + esc(siteOrigin) + '</code> to apply your storefront palette, font, and corner radius, or customize manually below.</p>'
                + '<div style="margin-bottom:12px;">'
                + '<button type="button" id="gcsw-match-style-btn" class="gcsw-btn gcsw-btn-cta">Match Storefront Design (1 Click)</button>'
                + '</div>'
                + renderFeedback('appearance')
                + '<div class="gcsw-row-3">'
                + '<div class="gcsw-field"><label for="gcsw-app-layout">Layout</label><select id="gcsw-app-layout" class="gcsw-control">'
                + '<option value="box"' + (layoutVal === 'box' ? ' selected' : '') + '>Box</option>'
                + '<option value="banner"' + (layoutVal === 'banner' ? ' selected' : '') + '>Banner</option>'
                + '<option value="bar"' + (layoutVal === 'bar' ? ' selected' : '') + '>Bar</option>'
                + '</select></div>'
                + '<div class="gcsw-field"><label for="gcsw-app-position">Position</label><select id="gcsw-app-position" class="gcsw-control">' + positionOpts + '</select></div>'
                + '<div class="gcsw-field"><label for="gcsw-app-radius">Border Radius (px)</label><input type="number" id="gcsw-app-radius" class="gcsw-control gcsw-tabular" min="0" max="50" value="' + esc(radiusVal) + '" /></div>'
                + '</div>'
                + '<div class="gcsw-color-grid">'
                + renderColorField('gcsw-col-primary', 'Primary', primaryColor)
                + renderColorField('gcsw-col-bg', 'Background', bgColor)
                + renderColorField('gcsw-col-text', 'Text', textColor)
                + renderColorField('gcsw-col-btn', 'Button', btnColor)
                + renderColorField('gcsw-col-btntext', 'Button Text', btnTextColor)
                + '</div>'
                + '<div class="gcsw-actions-row">'
                + '<button type="button" id="gcsw-save-appearance-btn" class="gcsw-btn gcsw-btn-primary">Save Banner Appearance</button>'
                + (urls.widget_editor ? '<a href="' + esc(urls.widget_editor) + '" target="_blank" rel="noopener noreferrer" class="gcsw-btn gcsw-btn-secondary">Open Full Visual Editor &rarr;</a>' : '')
                + '</div>'
                + '</div>'
                + '</div>'
                + '</div>';
        }

        function render() {
            var html = '<style>'
                + '.getcookies-paid-studio-mount{width:100%;margin:4px 0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;}'
                + '.getcookies-paid-studio-mount *{box-sizing:border-box;}'
                + '.gcsw-card{background:#fff;border:1px solid #d1d9e0;border-radius:14px;padding:18px;box-shadow:0 1px 2px rgba(15,23,42,.05),0 6px 18px rgba(15,23,42,.05);}'
                + '.gcsw-preview-card{background:linear-gradient(180deg,#ffffff 0%,#f8fafc 100%);}'
                + '.gcsw-header-row{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:16px;}'
                + '.gcsw-title{margin:6px 0 4px;font-size:17px;font-weight:700;color:#0f172a;}'
                + '.gcsw-subtitle{margin:0;font-size:13px;color:#475569;max-width:740px;line-height:1.5;}'
                + '.gcsw-badge{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.02em;text-transform:uppercase;}'
                + '.gcsw-badge-paid{background:#dcfce7;color:#166534;}'
                + '.gcsw-badge-preview{background:#e0f2fe;color:#075985;}'
                + '.gcsw-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;}'
                + '.gcsw-subcard{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px;}'
                + '.gcsw-subcard-head{display:flex;align-items:center;gap:6px;font-size:14px;margin-bottom:6px;color:#0f172a;}'
                + '.gcsw-muted{color:#64748b;}'
                + '.gcsw-small{font-size:12px;line-height:1.45;}'
                + '.gcsw-tabular{font-variant-numeric:tabular-nums;}'
                + '.gcsw-btn{min-height:40px;padding:8px 14px;border-radius:6px;border:1px solid transparent;font-size:13px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:6px;text-decoration:none;transition:transform 120ms ease-out,background-color 150ms ease,border-color 150ms ease;}'
                + '.gcsw-btn:active:not(:disabled){transform:scale(0.96);}'
                + '.gcsw-btn:disabled{opacity:.6;cursor:not-allowed;}'
                + '.gcsw-btn-sm{min-height:40px;padding:6px 12px;font-size:12px;}'
                + '.gcsw-btn-primary{background:#189eff;color:#fff;}'
                + '.gcsw-btn-primary:hover:not(:disabled){background:#0f84d9;color:#fff;text-decoration:none;}'
                + '.gcsw-btn-cta{background:#0f172a;color:#fff;}'
                + '.gcsw-btn-cta:hover:not(:disabled){background:#1e293b;color:#fff;text-decoration:none;}'
                + '.gcsw-btn-secondary{background:#fff;color:#0f172a;border-color:#cbd5e1;}'
                + '.gcsw-btn-secondary:hover:not(:disabled){background:#f1f5f9;color:#0f172a;text-decoration:none;}'
                + '.gcsw-control{width:100%;min-height:40px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;font-size:13px;color:#0f172a;}'
                + '.gcsw-snippet-box{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#fff;border:1px solid #cbd5e1;border-radius:6px;padding:6px 8px;margin-top:8px;}'
                + '.gcsw-snippet-box code{font-size:12px;overflow-wrap:anywhere;}'
                + '.gcsw-row-2{display:grid;grid-template-columns:1fr 1fr;gap:10px;}'
                + '.gcsw-row-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px;}'
                + '.gcsw-field label{display:block;font-size:12px;font-weight:600;color:#334155;margin-bottom:4px;}'
                + '.gcsw-count-bar{min-height:40px;display:flex;align-items:center;padding:6px 10px;background:#fff;border:1px solid #e2e8f0;border-radius:6px;font-size:12px;font-weight:600;color:#1e293b;}'
                + '.gcsw-toolbar{display:flex;gap:8px;margin:10px 0 8px;flex-wrap:wrap;}'
                + '.gcsw-toolbar input{flex:1 1 180px;}'
                + '.gcsw-cookie-list{max-height:240px;overflow-y:auto;background:#fff;border:1px solid #e2e8f0;border-radius:6px;margin-bottom:10px;}'
                + '.gcsw-cookie-row{min-height:40px;padding:8px 10px;display:flex;align-items:flex-start;gap:10px;border-bottom:1px solid #f1f5f9;margin:0;cursor:pointer;font-weight:400;transition:background-color 150ms ease;}'
                + '.gcsw-cookie-row:last-child{border-bottom:none;}'
                + '.gcsw-cookie-row:hover{background:#f8fafc;}'
                + '.gcsw-cookie-row input{margin-top:3px;width:16px;height:16px;flex:0 0 auto;}'
                + '.gcsw-cookie-title{font-size:13px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;}'
                + '.gcsw-pill{background:#e2e8f0;color:#334155;border-radius:999px;padding:1px 7px;font-size:11px;font-weight:600;}'
                + '.gcsw-color-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin-bottom:12px;}'
                + '.gcsw-color-wrap{display:flex;align-items:center;gap:6px;min-height:40px;padding:4px 8px;background:#fff;border:1px solid #cbd5e1;border-radius:6px;}'
                + '.gcsw-color-wrap input[type="color"]{width:28px;height:28px;padding:0;border:none;background:none;cursor:pointer;}'
                + '.gcsw-actions-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px;}'
                + '.gcsw-alert{padding:8px 12px;border-radius:6px;font-size:12px;margin:8px 0;}'
                + '.gcsw-alert-ok{background:#dcfce7;color:#166534;border:1px solid #bbf7d0;}'
                + '.gcsw-alert-err{background:#fee2e2;color:#991b1b;border:1px solid #fecaca;}'
                + '.gcsw-locked-area{opacity:.78;}'
                + '.gcsw-locked-row{cursor:default;}'
                + '.gcsw-swatch-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}'
                + '.gcsw-swatch{width:24px;height:24px;border-radius:6px;border:1px solid #cbd5e1;display:inline-block;}'
                + '</style>';

            if (state.loading) {
                html += '<div class="gcsw-card"><p class="gcsw-muted" style="margin:0;">Loading GetCookies Paid Mode status...</p></div>';
            } else if (state.error) {
                html += '<div class="gcsw-card"><div class="gcsw-alert gcsw-alert-err">Could not load GetCookies status: ' + esc(state.error) + '</div>'
                    + '<button type="button" id="gcsw-refresh-status-btn" class="gcsw-btn gcsw-btn-secondary">Retry</button></div>';
            } else if (state.status && state.status.paid_mode) {
                html += renderPaidStudio(state.status);
            } else {
                html += renderLockedPreview(state.status);
            }

            root.innerHTML = html;
            bindEvents();
        }

        function bindEvents() {
            var refreshBtn = root.querySelector('#gcsw-refresh-status-btn');
            if (refreshBtn) refreshBtn.addEventListener('click', loadStatus);

            var connectBtn = root.querySelector('#gcsw-connect-btn');
            if (connectBtn) {
                connectBtn.addEventListener('click', function () {
                    var url = buildConnectUrl();
                    var w = 560, h = 720;
                    var left = Math.max(0, Math.round((window.screen.width - w) / 2));
                    var top = Math.max(0, Math.round((window.screen.height - h) / 2));
                    var popup = window.open(url, 'getcookies_connect', 'width=' + w + ',height=' + h + ',left=' + left + ',top=' + top + ',resizable=yes,scrollbars=yes');
                    if (popup) {
                        popup.focus();
                    } else {
                        window.location.href = url;
                    }
                });
            }

            var copyBtn = root.querySelector('#gcsw-copy-snippet-btn');
            if (copyBtn) {
                copyBtn.addEventListener('click', function () {
                    copyText(TWIG_SNIPPET, copyBtn);
                });
            }

            var filterInput = root.querySelector('#gcsw-cookie-filter');
            if (filterInput) {
                filterInput.addEventListener('input', function () {
                    state.filterText = filterInput.value;
                    var pos = filterInput.selectionStart;
                    render();
                    var next = root.querySelector('#gcsw-cookie-filter');
                    if (next) {
                        next.focus();
                        if (typeof pos === 'number') next.setSelectionRange(pos, pos);
                    }
                });
            }

            root.querySelectorAll('.gcsw-cookie-cb').forEach(function (cb) {
                cb.addEventListener('change', function () {
                    var key = cb.getAttribute('data-key');
                    state.cookies.forEach(function (c) {
                        if (cookieKey(c) === key) c.visible = cb.checked;
                    });
                    var counter = root.querySelector('#gcsw-cookie-counter');
                    if (counter) {
                        var visibleCount = state.cookies.filter(function (c) { return c.visible !== false; }).length;
                        counter.textContent = 'Showing ' + visibleCount + ' of ' + state.cookies.length + ' detected cookies';
                    }
                });
            });

            var showAllBtn = root.querySelector('#gcsw-select-all-cookies');
            if (showAllBtn) {
                showAllBtn.addEventListener('click', function () {
                    state.cookies.forEach(function (c) { c.visible = true; });
                    render();
                });
            }

            var hideAllBtn = root.querySelector('#gcsw-hide-all-cookies');
            if (hideAllBtn) {
                hideAllBtn.addEventListener('click', function () {
                    state.cookies.forEach(function (c) { c.visible = false; });
                    render();
                });
            }

            root.querySelectorAll('.gcsw-color-wrap input[type="color"]').forEach(function (inp) {
                inp.addEventListener('input', function () {
                    var code = inp.parentNode.querySelector('code');
                    if (code) code.textContent = inp.value.toLowerCase();
                });
            });

            var matchBtn = root.querySelector('#gcsw-match-style-btn');
            if (matchBtn) {
                matchBtn.addEventListener('click', function () {
                    matchBtn.disabled = true;
                    matchBtn.textContent = 'Matching storefront design...';
                    apiFetch(API_BASE + '/api/v1/plugin/domains/' + encodeURIComponent(state.domainId) + '/match-style', {
                        method: 'POST',
                        body: JSON.stringify({ url: siteOrigin, palette_source: 'page', apply: true })
                    }, state.token).then(function (data) {
                        if (state.status && data.appearance) {
                            state.status.appearance = data.appearance;
                        }
                        setFeedback('appearance', 'ok', 'Matched and applied style from ' + (data.analyzed_url || siteOrigin) + '!');
                    }).catch(function (err) {
                        setFeedback('appearance', 'error', err.message || 'Style match failed.');
                    });
                });
            }

            var saveAppBtn = root.querySelector('#gcsw-save-appearance-btn');
            if (saveAppBtn) {
                saveAppBtn.addEventListener('click', function () {
                    saveAppBtn.disabled = true;
                    var payload = {
                        layout: root.querySelector('#gcsw-app-layout').value,
                        position: root.querySelector('#gcsw-app-position').value,
                        border_radius: Math.max(0, Math.min(50, parseInt(root.querySelector('#gcsw-app-radius').value, 10) || 0)),
                        primary_color: root.querySelector('#gcsw-col-primary').value,
                        background_color: root.querySelector('#gcsw-col-bg').value,
                        text_color: root.querySelector('#gcsw-col-text').value,
                        button_color: root.querySelector('#gcsw-col-btn').value,
                        button_text_color: root.querySelector('#gcsw-col-btntext').value
                    };
                    apiFetch(API_BASE + '/api/v1/plugin/domains/' + encodeURIComponent(state.domainId) + '/appearance', {
                        method: 'PATCH',
                        body: JSON.stringify(payload)
                    }, state.token).then(function (data) {
                        if (state.status && data.appearance) {
                            state.status.appearance = data.appearance;
                        }
                        setFeedback('appearance', 'ok', 'Banner appearance saved to GetCookies.');
                    }).catch(function (err) {
                        setFeedback('appearance', 'error', err.message || 'Could not save banner appearance.');
                    });
                });
            }

            var saveDeclBtn = root.querySelector('#gcsw-save-declaration-btn');
            if (saveDeclBtn) {
                saveDeclBtn.addEventListener('click', function () {
                    saveDeclBtn.disabled = true;
                    var layout = root.querySelector('#gcsw-decl-layout').value;
                    var hiddenCookies = state.cookies
                        .filter(function (c) { return c.visible === false; })
                        .map(cookieKey)
                        .filter(Boolean);

                    apiFetch(API_BASE + '/api/v1/plugin/domains/' + encodeURIComponent(state.domainId) + '/declaration', {
                        method: 'PUT',
                        body: JSON.stringify({ enabled: true, layout: layout, hidden_cookies: hiddenCookies })
                    }, state.token).then(function (data) {
                        if (Array.isArray(data.cookies)) {
                            state.cookies = data.cookies.slice();
                        }
                        if (state.status && state.status.declaration) {
                            state.status.declaration.layout = layout;
                            state.status.declaration.hidden_cookies = hiddenCookies;
                        }
                        saveShopwareConfig({ 'GetCookiesConsent.config.declarationLayout': layout });
                        setFeedback('declaration', 'ok', 'Cookie Page layout & visibility saved (' + (data.visible_cookies_count != null ? data.visible_cookies_count : state.cookies.length - hiddenCookies.length) + ' visible).');
                    }).catch(function (err) {
                        setFeedback('declaration', 'error', err.message || 'Could not save Cookie Declaration settings.');
                    });
                });
            }
        }

        function onMessage(event) {
            if (event.origin !== API_BASE) return;
            var d = event.data;
            if (!d || d.type !== 'getcookies:cms-connected' || !d.state || !expectedState || d.state !== expectedState) return;
            var domainId = extractUuid(d.domainId);
            if (!domainId) return;
            rotateConnectState();
            var pluginToken = String(d.pluginToken || '').trim();

            setInputVal('GetCookiesConsent.config.domainId', domainId);
            if (pluginToken) setInputVal('GetCookiesConsent.config.pluginToken', pluginToken);
            var patch = { 'GetCookiesConsent.config.domainId': domainId, 'GetCookiesConsent.config.enabled': true };
            if (pluginToken) patch['GetCookiesConsent.config.pluginToken'] = pluginToken;
            saveShopwareConfig(patch).then(loadStatus);
        }

        window.addEventListener('message', onMessage);
        loadStatus();
    }

    if (window.Shopware && Shopware.Component && typeof Shopware.Component.register === 'function') {
        Shopware.Component.register('getcookies-paid-studio', {
            render: function (h) {
                if (typeof h === 'function') {
                    return h('div', { staticClass: 'getcookies-paid-studio-mount' });
                }
                if (window.Shopware && Shopware.Vue && typeof Shopware.Vue.h === 'function') {
                    return Shopware.Vue.h('div', { class: 'getcookies-paid-studio-mount' });
                }
                return null;
            },
            mounted: function () {
                if (this.$el) {
                    mountPaidStudio(this.$el);
                }
            }
        });
    }
})();
