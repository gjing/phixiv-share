// ==UserScript==
// @name         Phixiv Share
// @namespace    https://github.com/gjing/phixiv-share
// @version      1.2.0
// @description  Add Phixiv Share button to pixiv
// @author       gjing
// @match        https://www.pixiv.net/*
// @run-at       document-idle
// @grant        GM_setClipboard
// @license      MIT
// @downloadURL https://update.greasyfork.org/scripts/490801/Phixiv%20Share.user.js
// @updateURL https://update.greasyfork.org/scripts/490801/Phixiv%20Share.meta.js
// ==/UserScript==
(function() {
  'use strict';

  var BUTTON_ID = 'phixiv-share-btn';
  var ITEM_CLASS = 'phixiv-share-item';
  var TOAST_ID = 'phixiv-toast';
  var STYLE_ID = 'phixiv-share-style';

  // 界面文案：中文页面用中文，其余语言用英文
  var STRINGS = {
    zh: {
      copyTitle: '复制 Phixiv 链接',
      copied: '已复制',
      copyFailed: '复制失败',
      notSupported: '当前页面不支持',
      phixivCopied: '已复制 Phixiv 链接'
    },
    en: {
      copyTitle: 'Copy Phixiv link',
      copied: 'Copied',
      copyFailed: 'Copy failed',
      notSupported: 'Not supported on this page',
      phixivCopied: 'Phixiv link copied'
    }
  };

  function t(key) {
    var lang = (document.documentElement.lang || navigator.language || '').toLowerCase();
    var dict = lang.indexOf('zh') === 0 ? STRINGS.zh : STRINGS.en;
    return dict[key] || STRINGS.en[key];
  }

  // 把当前 pixiv 页面地址转换为 phixiv 地址（只替换域名，避免误改路径/参数）
  function toPhixivUrl(href) {
    try {
      var u = new URL(href);
      if (!/(^|\.)pixiv\.net$/i.test(u.hostname)) return null;
      u.hostname = u.hostname.replace(/pixiv\.net$/i, 'phixiv.net');
      return u.href;
    } catch (e) {
      return null;
    }
  }

  function copyText(text) {
    // Tampermonkey 环境下优先用 GM_setClipboard，不受页面剪贴板权限限制
    if (typeof GM_setClipboard === 'function') {
      try {
        GM_setClipboard(text, 'text');
        return Promise.resolve(true);
      } catch (e) {
        // 继续走浏览器剪贴板 API
      }
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        return navigator.clipboard.writeText(text).then(function() {
          return true;
        }, function() {
          return fallbackCopy(text);
        });
      } catch (e) {
        // 继续走兜底方案
      }
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }

  // 当前 pixiv 顶栏是 Tailwind 三列 grid（类名里带 --responsive-header-height），
  // 这里同时保留对旧版顶栏类名 sc-181ts2x-0 以及其他可能结构的兼容。
  function findHeaderBar() {
    var grids = document.querySelectorAll('div.grid[class*="responsive-header-height"]');
    if (grids.length) return grids[0];

    var oldBar = document.getElementsByClassName('sc-181ts2x-0')[0];
    if (oldBar) return oldBar;

    // 兜底：从顶部搜索框向上找包含 3 列以上的 grid 容器
    var searchInput = document.querySelector('form input[placeholder]');
    if (searchInput) {
      var el = searchInput;
      while (el && el !== document.body) {
        if (el.tagName === 'DIV' && typeof el.className === 'string' &&
            el.className.indexOf('grid') !== -1 && el.children.length >= 3) {
          return el;
        }
        el = el.parentElement;
      }
    }
    return null;
  }

  function getMountPoint(bar) {
    // 旧版顶栏是一排按钮，直接追加即可
    if (bar.classList.contains('sc-181ts2x-0')) return bar;
    // 新版顶栏三列：左（菜单/logo） 中（搜索） 右（按钮区）
    if (bar.children.length >= 3) return bar.lastElementChild;
    return bar;
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#' + BUTTON_ID + ' {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  height: 40px;',
      '  padding: 0 16px;',
      '  border: 0;',
      '  border-radius: 9999px;',
      '  background-color: rgba(0, 0, 0, 0.04);',
      '  color: #474747;',
      '  font-family: inherit;',
      '  font-size: 14px;',
      '  font-weight: 700;',
      '  line-height: 1;',
      '  white-space: nowrap;',
      '  cursor: pointer;',
      '  transition: background-color .2s ease, color .2s ease;',
      '}',
      '#' + BUTTON_ID + ':hover { background-color: rgba(0, 0, 0, 0.08); }',
      '#' + BUTTON_ID + ':active { background-color: rgba(0, 0, 0, 0.12); }',
      '#' + BUTTON_ID + ':focus-visible { outline: 2px solid #0096fa; outline-offset: 2px; }',
      '#' + BUTTON_ID + '.phixiv-copied { color: #0096fa; }',
      'html[data-theme="dark"] #' + BUTTON_ID + ' { background-color: rgba(255, 255, 255, 0.08); color: #d1d1d1; }',
      'html[data-theme="dark"] #' + BUTTON_ID + ':hover { background-color: rgba(255, 255, 255, 0.14); }',
      'html[data-theme="dark"] #' + BUTTON_ID + ':active { background-color: rgba(255, 255, 255, 0.2); }',
      '#' + TOAST_ID + ' {',
      '  position: fixed;',
      '  top: 80px;',
      '  left: 50%;',
      '  transform: translateX(-50%);',
      '  z-index: 2147483647;',
      '  padding: 10px 20px;',
      '  border-radius: 9999px;',
      '  background-color: rgba(0, 0, 0, 0.82);',
      '  color: #fff;',
      '  font-size: 14px;',
      '  font-weight: 700;',
      '  line-height: 1.4;',
      '  white-space: nowrap;',
      '  pointer-events: none;',
      '  opacity: 0;',
      '  transition: opacity .2s ease;',
      '}',
      '#' + TOAST_ID + '.phixiv-toast-show { opacity: 1; }'
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
  }

  var toastTimer = null;
  function showToast(message) {
    ensureStyle();
    var toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement('div');
      toast.id = TOAST_ID;
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.remove('phixiv-toast-show');
    void toast.offsetWidth;
    toast.classList.add('phixiv-toast-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function() {
      toast.classList.remove('phixiv-toast-show');
      toastTimer = null;
    }, 1600);
  }

  function createButton() {
    var btn = document.createElement('button');
    btn.id = BUTTON_ID;
    btn.type = 'button';
    btn.textContent = 'PHIX';
    btn.title = t('copyTitle');
    btn.setAttribute('aria-label', t('copyTitle'));

    var timer = null;
    function showFeedback(text) {
      btn.textContent = text;
      btn.classList.add('phixiv-copied');
      if (timer) clearTimeout(timer);
      timer = setTimeout(function() {
        btn.textContent = 'PHIX';
        btn.classList.remove('phixiv-copied');
        timer = null;
      }, 1500);
    }

    btn.addEventListener('click', function() {
      // 点击时实时读取地址，SPA 切换页面后也能拿到当前链接
      var link = toPhixivUrl(window.location.href);
      if (!link) {
        showFeedback(t('notSupported'));
        return;
      }
      copyText(link).then(function(ok) {
        showFeedback(ok ? t('copied') : t('copyFailed'));
      });
    });

    return btn;
  }

  function ensureButton() {
    if (document.getElementById(BUTTON_ID)) return;
    var bar = findHeaderBar();
    if (!bar) return;
    var mount = getMountPoint(bar);
    if (!mount) return;
    ensureStyle();
    mount.appendChild(createButton());
  }

  // 在作品页「分享此作品」菜单中追加 Phixiv 选项
  function ensureShareItem() {
    var links = document.querySelectorAll('a[data-gtm-category^="gtm-share-by-"], a.gtm-share-by-twitter-in-detail-click');
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      var refLi = link.closest('li');
      var menu = link.closest('ul') || (refLi && refLi.parentElement);
      if (!menu || !refLi) continue;
      if (menu.querySelector('.' + ITEM_CLASS)) continue;

      // 优先从现有分享链接的参数里取作品地址，取不到则用当前页面地址
      var pageUrl = null;
      try {
        var u = new URL(link.href, window.location.href);
        pageUrl = u.searchParams.get('url') || u.searchParams.get('u') || null;
      } catch (e) {}
      var phixivUrl = toPhixivUrl(pageUrl || window.location.href);
      if (!phixivUrl) continue;

      // 克隆现有菜单项，沿用 pixiv 自己的类名和布局；只替换内容与行为
      var li = refLi.cloneNode(true);
      var a = li.querySelector('a');
      if (!a) continue;
      ensureStyle();
      a.className = String(a.className || '').split(/\s+/).filter(function(c) {
        return c && c.indexOf('gtm-') !== 0;
      }).join(' ') + ' ' + ITEM_CLASS;
      a.setAttribute('href', phixivUrl);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
      a.removeAttribute('data-gtm-category');
      a.removeAttribute('data-gtm-click');
      a.title = t('copyTitle');
      a.setAttribute('aria-label', t('copyTitle'));
      a.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="11" fill="#0096fa"></circle>' +
        '<path d="M9 17.5V6.5h4.1c2.3 0 3.9 1.4 3.9 3.6s-1.6 3.6-3.9 3.6H11v3.8H9zm2-5.6h1.8c1.2 0 2-.6 2-1.8s-.8-1.8-2-1.8H11v3.6z" fill="#fff"></path>' +
        '</svg><span>Phixiv</span>';

      a.addEventListener('click', function(url) {
        return function(e) {
          // 中键 / Ctrl(Cmd) / Shift / Alt 点击保持默认行为：在新标签页打开 phixiv
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          copyText(url).then(function(ok) {
            showToast(ok ? t('phixivCopied') : t('copyFailed'));
          });
        };
      }(phixivUrl));

      menu.appendChild(li);
    }
  }

  // 监听 DOM 变化：首次加载、SPA 路由切换、顶栏重渲染、分享菜单打开后都会自动补回
  var scheduled = false;
  function scheduleEnsure() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function() {
      scheduled = false;
      ensureButton();
      ensureShareItem();
    });
  }

  new MutationObserver(scheduleEnsure).observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  ensureButton();
})();
