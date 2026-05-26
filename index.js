// Cineby TV - Netflix-style UI for Tizen Smart TVs
// TizenBrew Module - Site Modification
// Tizen 3.0 / Chromium 47 Compatible

(function() {
  'use strict';

  // ========================================
  // POLYFILLS FOR CHROMIUM 47
  // ========================================
  // Object.assign polyfill
  if (typeof Object.assign !== 'function') {
    Object.assign = function(target) {
      if (target == null) {
        throw new TypeError('Cannot convert undefined or null to object');
      }
      var to = Object(target);
      var i = 1;
      for (i = 1; i < arguments.length; i++) {
        var nextSource = arguments[i];
        if (nextSource != null) {
          var keysArray = Object.keys(Object(nextSource));
          var nextIndex = 0;
          for (nextIndex = 0; nextIndex < keysArray.length; nextIndex++) {
            var nextKey = keysArray[nextIndex];
            to[nextKey] = nextSource[nextKey];
          }
        }
      }
      return to;
    };
  }

  // Array.prototype.find polyfill
  if (!Array.prototype.find) {
    Array.prototype.find = function(predicate) {
      if (this == null) {
        throw new TypeError('Array.prototype.find called on null or undefined');
      }
      if (typeof predicate !== 'function') {
        throw new TypeError('predicate must be a function');
      }
      var list = Object(this);
      var length = parseInt(list.length) || 0;
      var thisArg = arguments[1];
      var value;
      var i = 0;
      for (i = 0; i < length; i++) {
        value = list[i];
        if (predicate.call(thisArg, value, i, list)) {
          return value;
        }
      }
      return undefined;
    };
  }

  // ========================================
  // RECOVERY MODE STATE
  // ========================================
  var recoveryMode = {
    active: false,
    timeoutId: null,
    injectedStyles: [],
    injectedElements: []
  };

  // Long-press Enter key helpers
  var enterTimer = null;
  var enterLongPressed = false;

  // ========================================
  // RECOVERY MODE: REMOVE ALL MODIFICATIONS
  // ========================================
  function enterRecoveryMode() {
    if (recoveryMode.active) {
      return;
    }
    
    recoveryMode.active = true;
    console.warn('Cineby TV: Entering recovery mode - removing all modifications');

    try {
      // Remove injected styles
      var styleElement = document.getElementById('cineby-tv-styles');
      if (styleElement && styleElement.parentNode) {
        styleElement.parentNode.removeChild(styleElement);
      }

      // Remove back button
      var backButton = document.querySelector('.tv-back-button');
      if (backButton && backButton.parentNode) {
        backButton.parentNode.removeChild(backButton);
      }

      // Remove focus classes
      var focusedElements = document.querySelectorAll('.tv-focused');
      var i = 0;
      for (i = 0; i < focusedElements.length; i++) {
        focusedElements[i].classList.remove('tv-focused');
        focusedElements[i].classList.remove('animating');
      }

      // Remove event listeners by cloning body (removes all listeners)
      // This is a last resort - just log for now
      console.warn('Cineby TV: Recovery mode activated - original site should be visible');
    } catch (e) {
      console.error('Cineby TV: Error in recovery mode:', e);
    }
  }

  // ========================================
  // SAFE REDIRECT CHECK
  // ========================================
  function checkSafeRedirect() {
    try {
      var currentUrl = window.location.href;
      var targetDomain = 'cineby.gd';
      
      if (currentUrl.indexOf(targetDomain) === -1) {
        console.log('Cineby TV: Not on cineby.gd, skipping initialization');
        return false;
      }
      
      if (window.location.hash === '#cineby-tv-redirect') {
        console.log('Cineby TV: Redirect loop detected, skipping');
        return false;
      }
      
      return true;
    } catch (e) {
      console.error('Cineby TV: Error in redirect check:', e);
      return false;
    }
  }

  // ========================================
  // CONFIGURATION
  // ========================================
  var CONFIG = {
    viewports: [1920, 1280],
    focusColor: '#E50914',
    focusSize: '4px',
    focusAnimation: true,
    fontSizeMultiplier: 1.2,
    cardPadding: '16px',
    hideSelectors: [
      'header nav',
      'header > nav',
      '.sidebar',
      '.side-nav',
      '.left-menu',
      '.right-menu',
      '#cookie-banner',
      '.popup:not(.tv-content)',
      '.modal:not(.tv-content)',
      '.ad',
      '.advertisement',
      '.social-share',
      '.desktop-only',
      '[class*="cookie"]',
      '[id*="cookie"]'
    ],
    focusableSelectors: [
      'a[href]',
      'button',
      'input[type="text"]',
      'input[type="search"]'
    ],
    maxZIndex: 2147483647 // Maximum 32-bit integer
  };

  // ========================================
  // STATE MANAGEMENT
  // ========================================
  var state = {
    focusIndex: 0,
    focusableElements: [],
    currentViewport: 1920,
    initialized: false,
    lastFocus: null,
    initAttempts: 0,
    maxInitAttempts: 5,
    mouseMode: false,
    mouseX: 960, // Center of screen
    mouseY: 540,
    mouseSpeed: 25,
    pointerElement: null,
    badgeElement: null
  };

  // ========================================
  // VIRTUAL MOUSE IMPLEMENTATION
  // ========================================
  function injectVirtualMouse() {
    try {
      if (document.getElementById('tv-virtual-pointer')) {
        return;
      }

      // 1. Pointer element (styled as custom cursor)
      var pointer = document.createElement('div');
      pointer.id = 'tv-virtual-pointer';
      pointer.style.position = 'fixed';
      pointer.style.width = '24px';
      pointer.style.height = '24px';
      pointer.style.left = state.mouseX + 'px';
      pointer.style.top = state.mouseY + 'px';
      pointer.style.zIndex = '2147483647';
      pointer.style.pointerEvents = 'none';
      pointer.style.display = 'none'; // Hidden by default
      
      // Draw a nice SVG arrow for the pointer
      pointer.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M4.5 3V19.5L10 14L14.5 21L17.5 19L13 12L19.5 10L4.5 3Z" fill="#E50914" stroke="white" stroke-width="2" stroke-linejoin="round"/>' +
        '</svg>';

      // 2. Mouse mode active badge in corner
      var badge = document.createElement('div');
      badge.id = 'tv-mouse-badge';
      badge.style.position = 'fixed';
      badge.style.bottom = '20px';
      badge.style.right = '20px';
      badge.style.background = 'rgba(229, 9, 20, 0.9)'; // Netflix red
      badge.style.color = '#fff';
      badge.style.padding = '8px 16px';
      badge.style.borderRadius = '20px';
      badge.style.fontSize = '14px';
      badge.style.fontWeight = 'bold';
      badge.style.zIndex = '2147483647';
      badge.style.boxShadow = '0 0 10px rgba(0,0,0,0.5)';
      badge.style.pointerEvents = 'none';
      badge.style.display = 'none';
      badge.innerHTML = '🖱️ MOUSE MODE (Red button to exit)';

      document.body.appendChild(pointer);
      document.body.appendChild(badge);

      state.pointerElement = pointer;
      state.badgeElement = badge;
    } catch (e) {
      console.error('Cineby TV: Error injecting virtual mouse:', e);
    }
  }

  function updateVirtualMouse(dx, dy) {
    if (!state.mouseMode) return;

    try {
      // Move within window boundaries
      state.mouseX = Math.max(0, Math.min(window.innerWidth - 10, state.mouseX + dx));
      state.mouseY = Math.max(0, Math.min(window.innerHeight - 10, state.mouseY + dy));

      if (state.pointerElement) {
        state.pointerElement.style.left = state.mouseX + 'px';
        state.pointerElement.style.top = state.mouseY + 'px';
      }

      // Remove temporary hover effect from previous element
      var prevHover = document.querySelector('.tv-mouse-hover');
      if (prevHover) {
        prevHover.classList.remove('tv-mouse-hover');
      }

      // Find element under cursor and apply temporary hover highlight
      var el = document.elementFromPoint(state.mouseX, state.mouseY);
      if (el) {
        // Find closest interactable ancestor
        var interactable = el.closest('a, button, input, textarea, [role="button"], [class*="card"], [class*="poster"], [class*="item"]');
        if (interactable) {
          interactable.classList.add('tv-mouse-hover');
        }
      }
    } catch (e) {
      console.error('Cineby TV: Error updating virtual mouse:', e);
    }
  }

  function toggleMouseMode() {
    state.mouseMode = !state.mouseMode;
    console.log('Cineby TV: Mouse mode toggled to ' + state.mouseMode);

    if (state.pointerElement && state.badgeElement) {
      if (state.mouseMode) {
        // Reset to center of viewport
        state.mouseX = window.innerWidth / 2;
        state.mouseY = window.innerHeight / 2;
        state.pointerElement.style.left = state.mouseX + 'px';
        state.pointerElement.style.top = state.mouseY + 'px';
        
        state.pointerElement.style.display = 'block';
        state.badgeElement.style.display = 'block';

        // Blur any focused element
        if (state.lastFocus) {
          state.lastFocus.classList.remove('tv-focused');
          state.lastFocus.classList.remove('animating');
        }
      } else {
        state.pointerElement.style.display = 'none';
        state.badgeElement.style.display = 'none';
        
        // Remove hover style
        var prevHover = document.querySelector('.tv-mouse-hover');
        if (prevHover) {
          prevHover.classList.remove('tv-mouse-hover');
        }

        // Restore focus
        setFocus(state.focusIndex);
      }
    }
  }

  // ========================================
  // AGGRESSIVE AD BLOCKER
  // ========================================
  function setupAdBlocker() {
    try {
      // 1. Block advertisement popup windows (very common on streaming sites)
      window.open = function() {
        console.log('Cineby TV: Blocked window.open popup attempt');
        return null;
      };

      // 2. Intercept click events in the capturing phase to block ad redirects and overlays
      window.addEventListener('click', function(e) {
        var target = e.target;
        if (!target) return;

        // Check if the clicked element is an ad overlay (covers screen, high z-index)
        var style = window.getComputedStyle(target);
        var zIndex = parseInt(style.zIndex) || 0;
        var width = target.offsetWidth || 0;
        var height = target.offsetHeight || 0;

        if (zIndex > 100 && 
            width > window.innerWidth * 0.9 && 
            height > window.innerHeight * 0.9 && 
            !target.querySelector('video') && 
            !target.querySelector('iframe') &&
            target.id !== 'tv-virtual-pointer' &&
            target.id !== 'tv-mouse-badge') {
          console.log('Cineby TV: Blocked click on ad overlay. Removing overlay element:', target);
          e.preventDefault();
          e.stopPropagation();
          if (target.parentNode) {
            target.parentNode.removeChild(target);
          }
          return false;
        }

        // Also check if they clicked on a link pointing to an external ad site
        var anchor = target.closest('a');
        if (anchor) {
          var href = anchor.getAttribute('href') || '';
          if (href && 
              href.indexOf('cineby.gd') === -1 && 
              href.indexOf('vidsrc') === -1 &&
              href.indexOf('embed') === -1 &&
              href.indexOf('player') === -1 &&
              href.indexOf('/') !== 0 && 
              href.indexOf('#') !== 0 &&
              href.indexOf('javascript:') !== 0) {
            console.log('Cineby TV: Blocked click on third-party ad link:', href);
            e.preventDefault();
            e.stopPropagation();
            return false;
          }
        }
      }, true); // Capturing phase

      // 3. Periodic scan to remove malicious redirect overlays and untrusted iframes
      setInterval(function() {
        // A. Remove any iframe that does not host video playback or verified widgets
        var iframes = document.querySelectorAll('iframe');
        var i = 0;
        for (i = 0; i < iframes.length; i++) {
          var iframe = iframes[i];
          try {
            var src = iframe.src || '';
            var isVideoProvider = src.indexOf('vidsrc') !== -1 || 
                                  src.indexOf('embed') !== -1 || 
                                  src.indexOf('player') !== -1 || 
                                  src.indexOf('video') !== -1 || 
                                  src.indexOf('stream') !== -1 || 
                                  src.indexOf('youtube') !== -1 || 
                                  src.indexOf('ok.ru') !== -1 ||
                                  src.indexOf('cineby') !== -1 ||
                                  src === '';
            
            if (!isVideoProvider) {
              console.log('Cineby TV: Removed ad iframe:', src);
              if (iframe.parentNode) {
                iframe.parentNode.removeChild(iframe);
              }
            }
          } catch (err) {
            console.error('Cineby TV: Error scanning iframe:', err);
          }
        }

        // B. Hide overlay elements that cover the whole screen and capture clicks
        var allDivs = document.querySelectorAll('div');
        for (i = 0; i < allDivs.length; i++) {
          var div = allDivs[i];
          var style = window.getComputedStyle(div);
          
          // An invisible div covering the whole screen with high z-index is almost certainly a click-overlay ad
          if (style.position === 'fixed' || style.position === 'absolute') {
            var zIndex = parseInt(style.zIndex) || 0;
            var width = div.offsetWidth || 0;
            var height = div.offsetHeight || 0;
            
            // Check if it covers > 90% of screen and has high z-index but no visible child content of movie player
            if (zIndex > 100 && 
                width > window.innerWidth * 0.9 && 
                height > window.innerHeight * 0.9 && 
                !div.querySelector('video') && 
                !div.querySelector('iframe') &&
                div.id !== 'tv-virtual-pointer' &&
                div.id !== 'tv-mouse-badge') {
              console.log('Cineby TV: Hiding fullscreen ad overlay div:', div.className || div.id);
              div.style.display = 'none';
              div.style.visibility = 'hidden';
              div.style.pointerEvents = 'none';
              if (div.parentNode) {
                div.parentNode.removeChild(div);
              }
            }
          }
        }
      }, 1500);
      
      console.log('Cineby TV: Ad blocker initialized successfully');
    } catch (e) {
      console.error('Cineby TV: Error setting up ad blocker:', e);
    }
  }

  // ========================================
  // VIEWPORT HANDLER (MOVED TO TOP)
  // ========================================
  function handleResize() {
    try {
      var width = window.innerWidth;
      var newViewport = CONFIG.viewports[0];
      var i = 0;

      for (i = 0; i < CONFIG.viewports.length; i++) {
        if (width <= CONFIG.viewports[i]) {
          newViewport = CONFIG.viewports[i];
          break;
        }
      }

      if (newViewport !== state.currentViewport) {
        state.currentViewport = newViewport;
      }

      // Force viewport meta tag if missing
      var viewportMeta = document.querySelector('meta[name="viewport"]');
      if (!viewportMeta) {
        viewportMeta = document.createElement('meta');
        viewportMeta.name = 'viewport';
        viewportMeta.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no';
        if (document.head) {
          document.head.appendChild(viewportMeta);
        }
      }
    } catch (e) {
      console.error('Cineby TV: Error handling resize:', e);
    }
  }

  // ========================================
  // CSS INJECTION (SIMPLIFIED)
  // ========================================
  function addStyles() {
    try {
      // Remove existing style if present
      var existingStyle = document.getElementById('cineby-tv-styles');
      if (existingStyle && existingStyle.parentNode) {
        existingStyle.parentNode.removeChild(existingStyle);
      }

      if (!document.head) {
        console.error('Cineby TV: document.head not available');
        return false;
      }

      var style = document.createElement('style');
      style.id = 'cineby-tv-styles';
      style.setAttribute('data-cineby-tv', 'true');
      style.type = 'text/css';
      
      // Build style content as string
      var styleText = '';
      
      // Viewport and layout
      styleText += 'html { width: 100% !important; max-width: 100% !important; overflow-x: hidden !important; }';
      styleText += 'body { width: 100% !important; max-width: 100vw !important; min-width: 0 !important; overflow-x: hidden !important; margin: 0 !important; padding: 0 !important; background-color: #000 !important; color: #fff !important; z-index: 1 !important; }';
      styleText += '@media (min-width: 1280px) { body { min-width: 1280px !important; } }';
      styleText += '@media (min-width: 1920px) { body { min-width: 1920px !important; } }';

      // Hide desktop elements
      styleText += CONFIG.hideSelectors.join(', ') + ' { display: none !important; visibility: hidden !important; }';

      // Ensure main content is visible
      styleText += 'main, #main, .main, [role="main"], .content, #content, [class*="content"]:not([class*="ad"]):not([class*="cookie"]) { display: block !important; visibility: visible !important; opacity: 1 !important; z-index: 10 !important; }';

      // Focus styles - using safe z-index
      var safeZIndex = Math.min(99999, CONFIG.maxZIndex);
      styleText += '.tv-focused { outline: ' + CONFIG.focusSize + ' solid ' + CONFIG.focusColor + ' !important; box-shadow: 0 0 20px ' + CONFIG.focusColor + ', 0 0 40px ' + CONFIG.focusColor + ', 0 0 60px rgba(229, 9, 20, 0.3) !important; transform: scale(1.08) !important; transition: all 0.15s ease-out !important; z-index: ' + safeZIndex + ' !important; position: relative !important; }';

      // Focus animation
      styleText += '@keyframes focusPulse { 0%, 100% { box-shadow: 0 0 20px ' + CONFIG.focusColor + ', 0 0 40px ' + CONFIG.focusColor + ', 0 0 60px rgba(229, 9, 20, 0.3); } 50% { box-shadow: 0 0 30px ' + CONFIG.focusColor + ', 0 0 50px ' + CONFIG.focusColor + ', 0 0 70px rgba(229, 9, 20, 0.5); } }';
      styleText += '.tv-focused.animating { animation: focusPulse 2s ease-in-out infinite; }';

      // Card styles
      styleText += '[class*="card"], [class*="item"], [class*="poster"], [class*="movie"], [class*="video"] { transition: transform 0.15s ease-out, box-shadow 0.15s ease-out !important; cursor: pointer !important; border-radius: 4px !important; }';

      // Typography
      styleText += 'body { font-size: ' + CONFIG.fontSizeMultiplier + 'em !important; line-height: 1.4 !important; }';
      styleText += 'h1, h2, h3, h4, h5, h6, p, span, div { font-size: inherit !important; line-height: 1.4 !important; }';
      styleText += 'h1 { font-size: 2.5em !important; }';
      styleText += 'h2 { font-size: 2em !important; }';
      styleText += 'h3 { font-size: 1.75em !important; }';
      styleText += 'h4 { font-size: 1.5em !important; }';
      styleText += 'h5 { font-size: 1.25em !important; }';
      styleText += 'h6 { font-size: 1.1em !important; }';

      // Focusable elements
      styleText += 'a, button, [role="button"] { outline: none !important; transition: all 0.15s ease-out !important; }';
      styleText += 'a:focus, button:focus, [role="button"]:focus { outline: none !important; }';

      // Scrollbars
      styleText += '::-webkit-scrollbar { width: 0 !important; height: 0 !important; }';

      // Selection
      styleText += '*::-moz-selection { background: transparent !important; }';
      styleText += '*::selection { background: transparent !important; }';

      // Back button - safe z-index
      styleText += '.tv-back-button { position: fixed !important; top: 20px !important; left: 20px !important; background: rgba(0, 0, 0, 0.8) !important; color: white !important; border: 2px solid ' + CONFIG.focusColor + ' !important; padding: 12px 24px !important; font-size: 1.2em !important; border-radius: 8px !important; cursor: pointer !important; z-index: ' + safeZIndex + ' !important; }';
      styleText += '.tv-back-button.tv-focused { background: ' + CONFIG.focusColor + ' !important; }';
      styleText += '.tv-mouse-hover { outline: 3px solid ' + CONFIG.focusColor + ' !important; box-shadow: 0 0 15px ' + CONFIG.focusColor + ', 0 0 30px ' + CONFIG.focusColor + ' !important; transform: scale(1.03) !important; z-index: ' + safeZIndex + ' !important; position: relative !important; }';

      // Use textContent for Chromium 47 compatibility
      if (style.textContent !== undefined) {
        style.textContent = styleText;
      } else if (style.innerHTML !== undefined) {
        style.innerHTML = styleText;
      } else {
        style.appendChild(document.createTextNode(styleText));
      }

      document.head.appendChild(style);
      recoveryMode.injectedStyles.push(style);
      console.log('Cineby TV: Styles injected successfully');
      return true;
    } catch (e) {
      console.error('Cineby TV: Error adding styles:', e);
      return false;
    }
  }

  // ========================================
  // SPATIAL NAVIGATION ENGINE
  // ========================================
  function scanFocusableElements() {
    var elements = [];
    
    try {
      var selectors = CONFIG.focusableSelectors.join(', ');
      var queried = document.querySelectorAll(selectors);
      var i = 0;
      var el = null;
      
      for (i = 0; i < queried.length; i++) {
        el = queried[i];
        if (isElementVisible(el) && isElementInteractable(el)) {
          elements.push(el);
        }
      }
      
      state.focusableElements = elements;
      console.log('Cineby TV: Found ' + elements.length + ' focusable elements');
      return elements;
    } catch (e) {
      console.error('Cineby TV: Error scanning focusable elements:', e);
      state.focusableElements = [];
      return [];
    }
  }

  function isElementVisible(el) {
    if (!el) return false;
    
    try {
      if (el.offsetParent === null && el.tagName.toLowerCase() !== 'body') {
        return false;
      }

      var rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return false;
      }

      var style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }

      if (rect.top > window.innerHeight || rect.bottom < 0) {
        return false;
      }
      if (rect.left > window.innerWidth || rect.right < 0) {
        return false;
      }

      return true;
    } catch (e) {
      return false;
    }
  }

  function isElementInteractable(el) {
    if (!el) return false;

    try {
      var tagName = el.tagName.toLowerCase();
      if (tagName === 'script' || tagName === 'style' || tagName === 'noscript') {
        return false;
      }

      if (el.getAttribute('disabled')) {
        return false;
      }

      var style = window.getComputedStyle(el);
      if (style.pointerEvents === 'none') {
        return false;
      }

      return true;
    } catch (e) {
      return false;
    }
  }

  // ========================================
  // FOCUS MANAGEMENT
  // ========================================
  function setFocus(index) {
    if (state.focusableElements.length === 0) {
      return;
    }

    try {
      if (state.lastFocus) {
        state.lastFocus.classList.remove('tv-focused');
        state.lastFocus.classList.remove('animating');
      }

      if (index < 0) {
        index = 0;
      }
      if (index >= state.focusableElements.length) {
        index = state.focusableElements.length - 1;
      }

      state.focusIndex = index;
      var element = state.focusableElements[index];

      if (!element) {
        return;
      }

      element.classList.add('tv-focused');
      if (CONFIG.focusAnimation) {
        element.classList.add('animating');
      }

      try {
        element.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
          inline: 'center'
        });
      } catch (e) {
        element.scrollIntoView();
      }

      state.lastFocus = element;
    } catch (e) {
      console.error('Cineby TV: Error setting focus:', e);
    }
  }

  function moveFocus(direction) {
    if (state.focusableElements.length === 0) {
      scanFocusableElements();
      if (state.focusableElements.length === 0) {
        return;
      }
    }

    try {
      var currentEl = state.focusableElements[state.focusIndex];
      if (!currentEl) {
        setFocus(0);
        return;
      }

      var currentIndex = state.focusIndex;
      var bestIndex = -1;
      var bestScore = Infinity;

      var currentRect = currentEl.getBoundingClientRect();
      var currentCenterX = currentRect.left + currentRect.width / 2;
      var currentCenterY = currentRect.top + currentRect.height / 2;

      var i = 0;
      for (i = 0; i < state.focusableElements.length; i++) {
        if (i === currentIndex) continue;

        var el = state.focusableElements[i];
        var rect = el.getBoundingClientRect();
        var centerX = rect.left + rect.width / 2;
        var centerY = rect.top + rect.height / 2;

        var deltaX = centerX - currentCenterX;
        var deltaY = centerY - currentCenterY;
        var distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
        var score = distance;

        // Introduce misalignment penalties to prevent diagonal jumps
        if (direction === 'left' || direction === 'right') {
          score += Math.abs(deltaY) * 3; // Penalize vertical misalignment
        } else if (direction === 'up' || direction === 'down') {
          score += Math.abs(deltaX) * 3; // Penalize horizontal misalignment
        }

        var isCandidate = false;

        if (direction === 'up' && deltaY < -10 && Math.abs(deltaX) < currentRect.width * 2) {
          isCandidate = true;
        } else if (direction === 'down' && deltaY > 10 && Math.abs(deltaX) < currentRect.width * 2) {
          isCandidate = true;
        } else if (direction === 'left' && deltaX < -10 && Math.abs(deltaY) < currentRect.height * 2) {
          isCandidate = true;
        } else if (direction === 'right' && deltaX > 10 && Math.abs(deltaY) < currentRect.height * 2) {
          isCandidate = true;
        }

        if (isCandidate && score < bestScore) {
          bestScore = score;
          bestIndex = i;
        }
      }

      if (bestIndex !== -1) {
        setFocus(bestIndex);
      } else {
        if (direction === 'down' || direction === 'right') {
          if (currentIndex < state.focusableElements.length - 1) {
            setFocus(currentIndex + 1);
          }
        } else if (direction === 'up' || direction === 'left') {
          if (currentIndex > 0) {
            setFocus(currentIndex - 1);
          }
        }
      }
    } catch (e) {
      console.error('Cineby TV: Error moving focus:', e);
    }
  }

  // ========================================
  // REMOTE CONTROL HANDLER
  // ========================================
  function handleKeyDown(e) {
    var keyCode = e.keyCode;

    // Toggle mouse mode with Red color button (403)
    if (keyCode === 403 || e.key === 'ColorF0Red') {
      e.preventDefault();
      e.stopPropagation();
      toggleMouseMode();
      return;
    }

    // Enter keydown starts long-press detection
    if (keyCode === 13) {
      if (document.activeElement && 
          (document.activeElement.tagName.toLowerCase() === 'input' || 
           document.activeElement.tagName.toLowerCase() === 'textarea')) {
        // Let it fall through
      } else {
        e.preventDefault();
        e.stopPropagation();
        enterLongPressed = false;
        clearTimeout(enterTimer);
        enterTimer = setTimeout(function() {
          enterLongPressed = true;
          toggleMouseMode();
        }, 1000);
        return;
      }
    }

    // Handle Virtual Mouse Mode inputs
    if (state.mouseMode) {
      switch (keyCode) {
        case 37: // Left
          e.preventDefault();
          updateVirtualMouse(-state.mouseSpeed, 0);
          break;
        case 38: // Up
          e.preventDefault();
          updateVirtualMouse(0, -state.mouseSpeed);
          break;
        case 39: // Right
          e.preventDefault();
          updateVirtualMouse(state.mouseSpeed, 0);
          break;
        case 40: // Down
          e.preventDefault();
          updateVirtualMouse(0, state.mouseSpeed);
          break;
        case 10009: // Back/Return exits mouse mode
          e.preventDefault();
          toggleMouseMode();
          break;
      }
      e.stopPropagation();
      return;
    }

    // If typing in an input, let the browser/native OS handle keyboard input and navigation
    if (document.activeElement && 
        (document.activeElement.tagName.toLowerCase() === 'input' || 
         document.activeElement.tagName.toLowerCase() === 'textarea')) {
      if (keyCode === 10009) {
        document.activeElement.blur();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (keyCode === 13) {
        document.activeElement.blur();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      return; // Allow typing, moving caret, etc.
    }

    switch (keyCode) {
      case 37:
        e.preventDefault();
        moveFocus('left');
        break;
      case 38:
        e.preventDefault();
        moveFocus('up');
        break;
      case 39:
        e.preventDefault();
        moveFocus('right');
        break;
      case 40:
        e.preventDefault();
        moveFocus('down');
        break;
      case 10009:
        e.preventDefault();
        try {
          if (window.history.length > 1) {
            window.history.back();
          } else {
            var closeButtons = document.querySelectorAll('[class*="close"], [class*="back"], [aria-label*="close"]');
            if (closeButtons.length > 0) {
              closeButtons[0].click();
            }
          }
        } catch (err) {
          console.error('Cineby TV: Error handling back button:', err);
        }
        break;
      // Tizen Smart TV Media Remote Control Keys
      case 10252: // MediaPlayPause
        e.preventDefault();
        var videoToggle = document.querySelector('video');
        if (videoToggle) {
          if (videoToggle.paused) {
            videoToggle.play();
          } else {
            videoToggle.pause();
          }
        }
        break;
      case 415: // MediaPlay
        e.preventDefault();
        var videoPlay = document.querySelector('video');
        if (videoPlay && videoPlay.paused) {
          videoPlay.play();
        }
        break;
      case 19: // MediaPause
        e.preventDefault();
        var videoPause = document.querySelector('video');
        if (videoPause && !videoPause.paused) {
          videoPause.pause();
        }
        break;
      case 413: // MediaStop
        e.preventDefault();
        var videoStop = document.querySelector('video');
        if (videoStop) {
          videoStop.pause();
          videoStop.currentTime = 0;
        }
        break;
      case 412: // MediaRewind
        e.preventDefault();
        var videoRewind = document.querySelector('video');
        if (videoRewind) {
          videoRewind.currentTime = Math.max(0, videoRewind.currentTime - 10);
        }
        break;
      case 417: // MediaFastForward
        e.preventDefault();
        var videoFF = document.querySelector('video');
        if (videoFF) {
          videoFF.currentTime = Math.min(videoFF.duration || videoFF.currentTime, videoFF.currentTime + 10);
        }
        break;
      default:
        return;
    }

    e.stopPropagation();
  }

  function handleKeyUp(e) {
    var keyCode = e.keyCode;

    if (keyCode === 13) {
      clearTimeout(enterTimer);
      
      // If typing in an input, do nothing
      if (document.activeElement && 
          (document.activeElement.tagName.toLowerCase() === 'input' || 
           document.activeElement.tagName.toLowerCase() === 'textarea')) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      if (!enterLongPressed) {
        // Short press Enter - trigger action!
        if (state.mouseMode) {
          var el = document.elementFromPoint(state.mouseX, state.mouseY);
          if (el) {
            try {
              console.log('Cineby TV: Clicked element under cursor on KeyUp:', el);
              var interactable = el.closest('a, button, input, textarea, [role="button"]');
              if (interactable) {
                var tagName = interactable.tagName.toLowerCase();
                if (tagName === 'input' || tagName === 'textarea') {
                  interactable.focus();
                } else {
                  interactable.click();
                }
              } else {
                el.click();
              }
            } catch (err) {
              console.error('Cineby TV: Error clicking element under cursor:', err);
            }
          }
        } else {
          if (state.lastFocus) {
            try {
              var tagName = state.lastFocus.tagName.toLowerCase();
              if (tagName === 'input' || tagName === 'textarea') {
                state.lastFocus.focus();
              } else {
                state.lastFocus.click();
              }
            } catch (err) {
              console.error('Cineby TV: Error clicking element:', err);
            }
          }
        }
      }
      enterLongPressed = false;
    }
  }

  // ========================================
  // OBSERVER FOR DYNAMIC CONTENT
  // ========================================
  function setupMutationObserver() {
    try {
      if (!window.MutationObserver) {
        setInterval(function() {
          var before = state.focusableElements.length;
          scanFocusableElements();
          var after = state.focusableElements.length;

          if (before !== after && state.focusIndex >= state.focusableElements.length) {
            state.focusIndex = Math.max(0, state.focusableElements.length - 1);
          }
        }, 2000);
        return;
      }

      var observer = new MutationObserver(function(mutations) {
        var shouldRescan = false;
        var i = 0;
        for (i = 0; i < mutations.length; i++) {
          if (mutations[i].addedNodes.length > 0 || mutations[i].removedNodes.length > 0) {
            shouldRescan = true;
            break;
          }
        }

        if (shouldRescan) {
          var before = state.focusableElements.length;
          scanFocusableElements();
          var after = state.focusableElements.length;

          if (before !== after) {
            if (state.focusIndex >= state.focusableElements.length) {
              state.focusIndex = Math.max(0, state.focusableElements.length - 1);
            }
            setFocus(state.focusIndex);
          }
        }
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: false,
        characterData: false
      });
    } catch (e) {
      console.error('Cineby TV: Error setting up mutation observer:', e);
    }
  }

  // ========================================
  // BACK BUTTON INJECTION
  // ========================================
  function injectBackButton() {
    try {
      if (document.querySelector('.tv-back-button')) {
        return;
      }

      if (!document.body) {
        return;
      }

      var backButton = document.createElement('button');
      backButton.className = 'tv-back-button';
      backButton.innerHTML = '← Back';
      backButton.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        try {
          if (window.history.length > 1) {
            window.history.back();
          } else {
            var closeButtons = document.querySelectorAll('[class*="close"], [class*="back"], [aria-label*="close"]');
            if (closeButtons.length > 0) {
              closeButtons[0].click();
            }
          }
        } catch (err) {
          console.error('Cineby TV: Error in back button handler:', err);
        }
      });

      document.body.appendChild(backButton);
      recoveryMode.injectedElements.push(backButton);
    } catch (e) {
      console.error('Cineby TV: Error injecting back button:', e);
    }
  }

  // ========================================
  // ENSURE CONTENT VISIBILITY
  // ========================================
  function ensureContentVisible() {
    try {
      var mainContent = document.querySelector('main, #main, .main, [role="main"], .content, #content, [class*="container"]:not([class*="ad"]), [id*="container"]:not([id*="ad"])');
      if (mainContent) {
        mainContent.style.display = 'block';
        mainContent.style.visibility = 'visible';
        mainContent.style.opacity = '1';
        mainContent.style.zIndex = '10';
        console.log('Cineby TV: Main content found and made visible');
        return true;
      } else {
        var bodyChildren = document.body.children;
        var i = 0;
        var visibleCount = 0;
        for (i = 0; i < bodyChildren.length; i++) {
          var child = bodyChildren[i];
          var tagName = child.tagName.toLowerCase();
          if (tagName !== 'script' && tagName !== 'style' && !child.classList.contains('tv-back-button')) {
            var computedStyle = window.getComputedStyle(child);
            if (computedStyle.display === 'none' || computedStyle.visibility === 'hidden') {
              child.style.display = '';
              child.style.visibility = '';
              child.style.zIndex = '10';
              visibleCount++;
            }
          }
        }
        console.log('Cineby TV: Made', visibleCount, 'elements visible');
        return visibleCount > 0;
      }
    } catch (e) {
      console.error('Cineby TV: Error ensuring content visibility:', e);
      return false;
    }
  }

  // ========================================
  // INITIALIZATION
  // ========================================
  function init() {
    if (state.initialized) {
      return;
    }

    if (!checkSafeRedirect()) {
      return;
    }

    state.initAttempts++;
    if (state.initAttempts > state.maxInitAttempts) {
      console.error('Cineby TV: Max initialization attempts reached');
      enterRecoveryMode();
      return;
    }

    try {
      console.log('Cineby TV: Initializing... (attempt ' + state.initAttempts + ')');

      // Add CSS styles first
      if (!addStyles()) {
        console.error('Cineby TV: Failed to add styles');
        if (state.initAttempts >= state.maxInitAttempts) {
          enterRecoveryMode();
        }
        return;
      }

      // Ensure main content is visible
      ensureContentVisible();

      // Scan for focusable elements
      scanFocusableElements();

      // Set initial focus
      if (state.focusableElements.length > 0) {
        setFocus(0);
      }

      // Setup event listeners
      document.addEventListener('keydown', handleKeyDown, true);
      document.addEventListener('keyup', handleKeyUp, true);
      window.addEventListener('resize', handleResize);

      // Setup observer for dynamic content
      setupMutationObserver();

      // Inject back button
      injectBackButton();

      // Inject virtual mouse pointer
      injectVirtualMouse();

      // Setup ad blocker
      setupAdBlocker();

      // Periodic rescan
      setInterval(function() {
        scanFocusableElements();
      }, 3000);

      state.initialized = true;
      console.log('Cineby TV: Initialization complete!');
      console.log('Cineby TV: Found ' + state.focusableElements.length + ' focusable elements');

      // Clear recovery timeout since we succeeded
      if (recoveryMode.timeoutId) {
        clearTimeout(recoveryMode.timeoutId);
        recoveryMode.timeoutId = null;
      }
    } catch (e) {
      console.error('Cineby TV: Error during initialization:', e);
      state.initialized = false;
      
      if (state.initAttempts >= state.maxInitAttempts) {
        enterRecoveryMode();
      }
    }
  }

  // ========================================
  // STAGGERED START FUNCTION
  // ========================================
  function start() {
    try {
      // VIEWPORT LOGIC AT TOP (as requested)
      handleResize();

      // Staggered initialization: 1s, 3s, 5s
      setTimeout(function() {
        try {
          init();
        } catch (e) {
          console.error('Cineby TV: Error in 1s init:', e);
        }
      }, 1000);

      setTimeout(function() {
        if (!state.initialized) {
          try {
            console.log('Cineby TV: Retrying initialization at 3s');
            init();
          } catch (e) {
            console.error('Cineby TV: Error in 3s init:', e);
          }
        }
      }, 3000);

      setTimeout(function() {
        if (!state.initialized) {
          try {
            console.log('Cineby TV: Final retry at 5s');
            init();
          } catch (e) {
            console.error('Cineby TV: Error in 5s init:', e);
            enterRecoveryMode();
          }
        }
      }, 5000);

      // Set recovery mode timeout (5 seconds total)
      recoveryMode.timeoutId = setTimeout(function() {
        if (!state.initialized) {
          console.error('Cineby TV: Initialization timeout - entering recovery mode');
          enterRecoveryMode();
        }
      }, 5000);

      // Also listen for DOM ready states
      var readyState = document.readyState;
      
      if (readyState === 'complete' || readyState === 'interactive') {
        // Already handled by timeouts above
      } else {
        document.addEventListener('DOMContentLoaded', function() {
          setTimeout(function() {
            if (!state.initialized) {
              try {
                init();
              } catch (e) {
                console.error('Cineby TV: Error in DOMContentLoaded init:', e);
              }
            }
          }, 1000);
        });
      }
    } catch (e) {
      console.error('Cineby TV: Critical error in start function:', e);
      enterRecoveryMode();
    }
  }

  // ========================================
  // MAIN ENTRY POINT WITH MASSIVE TRY-CATCH
  // ========================================
  try {
    start();
  } catch (e) {
    console.error('Cineby TV: Critical error - entering recovery mode immediately:', e);
    enterRecoveryMode();
  }

})();
