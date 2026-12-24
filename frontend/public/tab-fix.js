// tab-fix.js — Date input field tab navigation override.
// Intercepts Tab and Shift keys inside date inputs to directly move focus to the next/previous form field,
// bypassing the browser's default behavior of sub-tab navigation inside the day/month/year parts.
(function () {
  let shiftPressedOnTarget = null;
  let otherKeyPressed = false;

  // Track keydown on document body to catch bubbles
  document.addEventListener('keydown', function (e) {
    const target = e.target;
    if (target && target.tagName === 'INPUT' && target.type === 'date') {
      if (e.key === 'Shift') {
        shiftPressedOnTarget = target;
        otherKeyPressed = false;
      } else if (e.key === 'Tab') {
        e.preventDefault();
        moveFocus(target, e.shiftKey ? -1 : 1);
        otherKeyPressed = true;
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const tzoffset = (new Date()).getTimezoneOffset() * 60000;
        target.value = (new Date(Date.now() - tzoffset)).toISOString().slice(0, 10);
        
        // Trigger input/change events so other JS logic knows the value updated
        target.dispatchEvent(new Event('input', { bubbles: true }));
        target.dispatchEvent(new Event('change', { bubbles: true }));
        
        otherKeyPressed = true;
      } else {
        otherKeyPressed = true;
      }
    }
  });

  // Track keyup for Shift key by itself
  document.addEventListener('keyup', function (e) {
    const target = e.target;
    if (target && target.tagName === 'INPUT' && target.type === 'date') {
      if (e.key === 'Shift') {
        if (shiftPressedOnTarget === target && !otherKeyPressed) {
          // If only the Shift key was pressed and released inside the date box
          moveFocus(target, 1);
        }
        shiftPressedOnTarget = null;
      }
    }
  });

  // Function to move focus to the next/previous visible and enabled focusable element
  function moveFocus(target, direction) {
    const focusables = Array.from(document.querySelectorAll('input, select, textarea, button, [tabindex]'))
      .filter(el => {
        // Exclude disabled elements
        if (el.disabled) return false;
        
        // Exclude hidden inputs
        if (el.tagName === 'INPUT' && el.type === 'hidden') return false;
        
        // Exclude tabIndex = -1
        if (el.hasAttribute('tabindex') && el.getAttribute('tabindex') === '-1') return false;
        
        // Exclude elements with style display: none or visibility: hidden
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        
        // Exclude elements that have 0 width/height (not visible/rendered)
        if (el.offsetWidth === 0 && el.offsetHeight === 0) return false;
        
        return true;
      });

    const index = focusables.indexOf(target);
    if (index !== -1) {
      let nextIndex = index + direction;
      if (nextIndex >= focusables.length) {
        nextIndex = 0;
      } else if (nextIndex < 0) {
        nextIndex = focusables.length - 1;
      }
      
      const nextEl = focusables[nextIndex];
      if (nextEl) {
        nextEl.focus();
        if (nextEl.tagName === 'INPUT' && typeof nextEl.select === 'function') {
          nextEl.select();
        }
      }
    }
  }
})();

if (typeof window.toggleGroup !== 'function') {
  window.toggleGroup = function (toggleId, panelId) {
    var btn = document.getElementById(toggleId);
    var panel = document.getElementById(panelId);
    if (!btn || !panel) return;
    btn.classList.toggle('open');
    panel.classList.toggle('open');
    adjustNavDropdown(panel);
  };
}

if (typeof window.toggleRTA !== 'function') {
  window.toggleRTA = function () {
    window.toggleGroup('rta-toggle', 'rta-children');
  };
}

function adjustNavDropdown(panel) {
  if (!panel || !panel.classList || !panel.classList.contains('nav-children')) return;
  if (panel.classList.contains('open')) {
    panel.style.maxHeight = Math.max(panel.scrollHeight + 24, 900) + 'px';
  } else {
    panel.style.maxHeight = '';
  }
}

(function ensureAdminDropdownsCanExpand() {
  var style = document.createElement('style');
  style.textContent = '.nav-children.open{max-height:1200px!important;}';
  document.head.appendChild(style);

  document.addEventListener('DOMContentLoaded', function () {
    ensureAdminActivityPages();
    document.querySelectorAll('.nav-children.open').forEach(adjustNavDropdown);
    document.querySelectorAll('.nav-group-toggle').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setTimeout(function () {
          ensureAdminActivityPages();
          document.querySelectorAll('.nav-children').forEach(adjustNavDropdown);
        }, 0);
      });
    });
  });
})();

function ensureAdminActivityPages() {
  var closedBir = document.querySelector('a[href="acbir.html"]');
  if (!closedBir || !closedBir.parentNode) return;

  if (!document.querySelector('a[href="apa.html"]')) {
    closedBir.parentNode.insertBefore(
      buildAdminNavLink('apa.html', '&#128221;', 'Pending Activity'),
      closedBir.nextSibling
    );
  }

  if (!document.querySelector('a[href="acpa.html"]')) {
    var apa = document.querySelector('a[href="apa.html"]') || closedBir;
    apa.parentNode.insertBefore(
      buildAdminNavLink('acpa.html', '&#9989;', 'Closed Activity'),
      apa.nextSibling
    );
  }
}

function buildAdminNavLink(href, icon, text) {
  var link = document.createElement('a');
  link.className = 'nav-item';
  link.href = href;
  link.innerHTML = '<span class="icon">' + icon + '</span> ' + text;
  return link;
}

(function ensureUniversalSearchFiltersImmediately() {
  function isSearchInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    var type = String(el.type || 'text').toLowerCase();
    if (type !== 'text' && type !== 'search') return false;
    if (el.disabled || el.readOnly) return false;
    var id = String(el.id || '');
    var cls = String(el.className || '');
    var ph = String(el.placeholder || '');
    var oninput = String(el.getAttribute('oninput') || '');
    var onkeyup = String(el.getAttribute('onkeyup') || '');
    return /search/i.test(id + ' ' + cls + ' ' + ph) ||
      /applyFilters|filter|renderTable|renderBIR|renderClosedTable|searchTable/i.test(oninput + ' ' + onkeyup);
  }

  function hardenSearchEl(el) {
    if (!isSearchInput(el) || el.dataset.searchHardened === '1') return;
    el.dataset.searchHardened = '1';
    el.setAttribute('autocomplete', 'off');
    el.setAttribute('autocorrect', 'off');
    el.setAttribute('autocapitalize', 'off');
    el.setAttribute('spellcheck', 'false');
    el._lastSearchVal = el.value;
  }

  function syncIfChanged(el) {
    if (!isSearchInput(el)) return;
    hardenSearchEl(el);
    if (el.value !== el._lastSearchVal) {
      el._lastSearchVal = el.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('input').forEach(hardenSearchEl);
  });
  document.addEventListener('focusin', function (e) {
    hardenSearchEl(e.target);
  }, true);
  document.addEventListener('input', function (e) {
    if (!isSearchInput(e.target)) return;
    hardenSearchEl(e.target);
    e.target._lastSearchVal = e.target.value;
  }, true);
  ['compositionend', 'change', 'search'].forEach(function (evt) {
    document.addEventListener(evt, function (e) {
      if (!isSearchInput(e.target)) return;
      if (evt === 'compositionend') {
        e.target._lastSearchVal = null;
      }
      syncIfChanged(e.target);
    }, true);
  });
  ['paste', 'cut'].forEach(function (evt) {
    document.addEventListener(evt, function (e) {
      if (!isSearchInput(e.target)) return;
      var target = e.target;
      setTimeout(function () { syncIfChanged(target); }, 0);
    }, true);
  });
  document.addEventListener('keyup', function (e) {
    if (!isSearchInput(e.target)) return;
    if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta' || e.key === 'Tab' || e.key === 'Escape') return;
    syncIfChanged(e.target);
  }, true);
})();
