(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const hover = matchMedia('(any-hover: hover)');
  const dialog = $('.demo-dialog');
  const player = $('video', dialog);
  const compare = $('.mode-switch', dialog);
  const film = $('.film-window');
  const strip = film && $('.film-sequence', film);
  const reelToggle = $('.reel-toggle');
  let observedFrame;
  let opener;
  let reelPaused = reduced.matches;
  let onScreen = false;
  let pointerInside = false;
  let touchInProgress = false;
  let manualUntil = 0;
  let cycle = 0;
  let animation;
  let previousTime;
  let remainder = 0;
  document.documentElement.classList.add('enhanced');

  const galleries = new Map();
  const zoomMedia = matchMedia('(hover:hover) and (min-width:721px) and (prefers-reduced-motion:no-preference)');
  let enlarged;
  function dismissZoom() {
    if (enlarged) enlarged.removeAttribute('data-enlarged');
    enlarged = undefined;
  }

  function stopPreview() {
    if (!observedFrame) return;
    $('video', observedFrame).pause();
    observedFrame.classList.remove('is-playing');
    observedFrame = undefined;
  }

  function preview(frame) {
    if (!frame || observedFrame === frame || reduced.matches || dialog.open || document.hidden) return;
    const video = $('video', frame);
    if (!video) return;
    stopPreview();
    observedFrame = frame;
    if (!video.hasAttribute('src')) video.src = video.dataset.src;
    video.muted = true;
    video.play().then(() => {
      if (observedFrame === frame) frame.classList.add('is-playing');
    }).catch(() => {
      if (observedFrame === frame) stopPreview();
    });
  }

  function setReelLabel() {
    if (!reelToggle) return;
    $('span', reelToggle).textContent = reelPaused ? 'Play reel' : 'Pause reel';
    $('use', reelToggle).setAttribute('href', reelPaused ? '#i-play' : '#i-pause');
    reelToggle.setAttribute('aria-pressed', String(reelPaused));
  }

  // A full sequence on either side keeps real cards reachable by keyboard and
  // lets the same native scroll surface support dragging, stepping and looping.
  function copyStrip() {
    const copy = strip.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    for (const link of $$('a', copy)) link.tabIndex = -1;
    return copy;
  }
  if (film) {
    strip.before(copyStrip());
    strip.after(copyStrip());
  }

  function measure() {
    const width = strip.getBoundingClientRect().width;
    const proportion = cycle ? (film.scrollLeft % cycle) / cycle : 0;
    cycle = width;
    film.scrollLeft = cycle * (1 + proportion);
  }

  function wrapScroll() {
    if (!cycle) return;
    if (film.scrollLeft >= 2 * cycle) film.scrollLeft -= cycle;
    else if (film.scrollLeft < cycle * .25) film.scrollLeft += cycle;
  }

  function advance(time) {
    const elapsed = previousTime === undefined ? 0 : Math.min(time - previousTime, 60);
    previousTime = time;
    if (!reelPaused && !pointerInside && !touchInProgress && !film.contains(document.activeElement) && time > manualUntil) {
      remainder += elapsed * .031;
      const pixels = Math.floor(remainder);
      if (pixels > 0) {
        remainder -= pixels;
        film.scrollLeft += pixels;
        wrapScroll();
      }
    }
    animation = requestAnimationFrame(advance);
  }

  function refreshAnimation() {
    if (!film) return;
    cancelAnimationFrame(animation);
    previousTime = undefined;
    if (onScreen && !document.hidden && !dialog.open && !reelPaused) animation = requestAnimationFrame(advance);
  }

  if (film) {
    measure();
    new ResizeObserver(measure).observe(strip);
    new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      refreshAnimation();
    }).observe(film);
    film.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && hover.matches) pointerInside = true; });
    film.addEventListener('pointerleave', () => { pointerInside = false; });
    film.addEventListener('pointerdown', () => { touchInProgress = true; });
    function releasePointer() {
      if (!touchInProgress) return;
      touchInProgress = false;
      manualUntil = performance.now() + 1200;
    }
    window.addEventListener('pointerup', releasePointer);
    window.addEventListener('pointercancel', releasePointer);
    film.addEventListener('scrollend', () => { if (!touchInProgress) wrapScroll(); });
    reelToggle.addEventListener('click', () => {
      reelPaused = !reelPaused;
      setReelLabel();
      refreshAnimation();
    });
    setReelLabel();
    for (const button of $$('[data-step]')) button.addEventListener('click', () => {
      manualUntil = performance.now() + 1600;
      wrapScroll();
      const spacing = parseFloat(getComputedStyle(strip).columnGap);
      const distance = $('.film-card', strip).getBoundingClientRect().width + spacing;
      film.scrollBy({left: Number(button.dataset.step) * distance, behavior: reduced.matches ? 'instant' : 'smooth'});
    });
  }

  function pagination(controls, step) {
    const bar = $('#media-pagination').content.firstElementChild.cloneNode(true);
    for (const button of $$('button', bar)) {
      button.setAttribute('aria-controls', controls);
      button.addEventListener('click', () => step(Number(button.dataset.mediaStep)));
    }
    return bar;
  }

  for (const gallery of $$('.paper-gallery')) {
    const track = $('.gallery-track', gallery);
    const slides = $$('.paper-media', track);
    if (slides.length < 2) continue;
    const bar = pagination(track.id, delta => select((requested ?? current) + delta));
    const counter = $('.media-counter', bar);
    let current = 0;
    let requested;
    let drag;
    let suppressClick = false;
    gallery.append(bar);

    function indicate(index) {
      current = index;
      counter.textContent = (index + 1) + ' / ' + slides.length;
      slides.forEach((slide, i) => { slide.tabIndex = i === index ? 0 : -1; });
    }
    function select(index, instant = false) {
      requested = (index + slides.length) % slides.length;
      const slide = slides[requested];
      dismissZoom();
      if (track.contains(observedFrame)) stopPreview();
      track.scrollTo({left: slide.parentElement.offsetLeft, behavior: instant || reduced.matches ? 'instant' : 'smooth'});
      if (track.contains(document.activeElement)) slide.focus({preventScroll: true});
    }
    function stepFromKey(event) {
      const index = {ArrowLeft: (requested ?? current) - 1, ArrowRight: (requested ?? current) + 1, Home: 0, End: slides.length - 1}[event.key];
      if (index === undefined || event.altKey || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      select(index);
    }
    gallery.addEventListener('keydown', stepFromKey);
    track.addEventListener('scroll', () => {
      dismissZoom();
      if (track.contains(observedFrame)) stopPreview();
      const index = Math.min(slides.length - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth)));
      if (index !== current) indicate(index);
      if (index === requested && Math.abs(slides[index].parentElement.offsetLeft - track.scrollLeft) < 2) requested = undefined;
    }, {passive: true});
    track.addEventListener('wheel', () => { requested = undefined; }, {passive: true});
    track.addEventListener('dragstart', event => event.preventDefault());
    track.addEventListener('pointerdown', event => {
      requested = undefined;
      suppressClick = false;
      if (event.pointerType === 'mouse' && event.button === 0) {
        drag = {id: event.pointerId, x: event.clientX, left: track.scrollLeft, index: current};
      }
    });
    track.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id || !event.buttons) return;
      const distance = drag.x - event.clientX;
      if (!suppressClick && Math.abs(distance) < 6) return;
      if (!suppressClick) {
        dismissZoom();
        track.setPointerCapture(event.pointerId);
        track.classList.add('is-dragging');
        suppressClick = true;
      }
      track.scrollLeft = drag.left + distance;
    });
    function endDrag(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const start = drag;
      drag = undefined;
      if (!suppressClick) return;
      const distance = start.x - event.clientX;
      const delta = event.type === 'pointerup' && Math.abs(distance) > Math.min(40, track.clientWidth * .14) ? Math.sign(distance) : 0;
      track.classList.remove('is-dragging');
      select(Math.max(0, Math.min(slides.length - 1, start.index + delta)));
    }
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    track.addEventListener('click', event => {
      if (suppressClick && event.detail) event.preventDefault();
    }, true);
    indicate(0);
    galleries.set(gallery, {slides, select});
  }

  const figurePane = document.createElement('div');
  figurePane.className = 'figure-pane';
  figurePane.id = 'figure-pane';
  figurePane.tabIndex = 0;
  figurePane.setAttribute('role', 'region');
  figurePane.setAttribute('aria-label', 'Research figure');
  figurePane.hidden = true;
  const image = document.createElement('img');
  figurePane.append(image);
  player.after(figurePane);

  const fullImage = $('.full-figure', dialog);
  function sizeFigure(full) {
    figurePane.classList.toggle('full-size', full);
    fullImage.textContent = full ? 'Fit image' : 'Full-size image';
    fullImage.setAttribute('aria-pressed', String(full));
  }
  fullImage.addEventListener('click', () => sizeFigure(!figurePane.classList.contains('full-size')));

  function clearPlayer() {
    player.pause();
    player.onloadedmetadata = null;
    player.preload = 'none';
    if (player.hasAttribute('src')) {
      player.removeAttribute('src');
      player.load();
    }
  }
  let activeGallery;
  let activeIndex;
  const dialogPaging = pagination(dialog.id, stepDialog);
  $('.dialog-links', dialog).prepend(dialogPaging);
  function stepDialog(delta) {
    if (!activeGallery) return;
    const index = (activeIndex + delta + activeGallery.slides.length) % activeGallery.slides.length;
    showDemo(activeGallery.slides[index]);
  }
  function showDemo(link) {
    dismissZoom();
    stopPreview();
    clearPlayer();
    opener = link;
    const paper = link.closest('.paper');
    activeGallery = paper && galleries.get($('.paper-gallery', paper));
    activeIndex = activeGallery?.slides.findIndex(slide => slide.href === link.href) ?? -1;
    if (activeIndex < 0) activeGallery = undefined;
    dialogPaging.hidden = !activeGallery;
    if (activeGallery) {
      $('.media-counter', dialogPaging).textContent = (activeIndex + 1) + ' / ' + activeGallery.slides.length;
      activeGallery.select(activeIndex, true);
    }
    const thumb = $('img', link) || (activeGallery && $('img', activeGallery.slides[activeIndex])) || (paper && $('img', paper));
    const isImage = link.hasAttribute('data-zoom');
    $('#dialog-title').textContent = link.dataset.title;
    $('.dialog-details p').textContent = link.dataset.description || '';
    const more = $('.project-page', dialog);
    more.hidden = !link.dataset.project;
    if (link.dataset.project) more.href = link.dataset.project;
    fullImage.hidden = !isImage;
    sizeFigure(false);
    compare.hidden = !link.hasAttribute('data-comparison');
    for (const button of $$('[data-mode]', compare)) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === 'radar'));
    }
    player.hidden = isImage;
    figurePane.hidden = !isImage;
    if (isImage) {
      image.src = link.href;
      image.alt = thumb?.alt || link.dataset.title;
    } else {
      player.poster = link.dataset.poster || thumb?.src || '';
      player.src = link.href;
      player.muted = true;
    }
    if (!dialog.open) dialog.showModal();
    refreshAnimation();
    if (!isImage) player.play().catch(() => {});
  }
  document.addEventListener('click', e => {
    const link = e.target.closest('[data-demo], [data-zoom]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !dialog.showModal) return;
    e.preventDefault();
    showDemo(link);
  });
  $('.dialog-bar > button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    if (!activeGallery || figurePane.classList.contains('full-size') || event.target === player || event.target.closest('.mode-switch')) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    stepDialog(event.key === 'ArrowRight' ? 1 : -1);
  });
  let touchStart;
  dialog.addEventListener('touchstart', event => {
    touchStart = null;
    if (!activeGallery || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const fitFigure = figurePane.contains(event.target) && !figurePane.classList.contains('full-size');
    const videoSurface = event.target === player && touch.clientY < player.getBoundingClientRect().bottom - 54;
    if (fitFigure || videoSurface) touchStart = touch;
  }, {passive: true});
  dialog.addEventListener('touchcancel', () => { touchStart = null; });
  dialog.addEventListener('touchend', event => {
    if (!touchStart || event.touches.length) return;
    const dx = event.changedTouches[0].clientX - touchStart.clientX;
    const dy = event.changedTouches[0].clientY - touchStart.clientY;
    touchStart = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.4 * Math.abs(dy)) stepDialog(dx < 0 ? 1 : -1);
  }, {passive: true});
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    // A previous close event may arrive after the next preview has opened.
    if (dialog.open) return;
    clearPlayer();
    image.removeAttribute('src');
    if (activeGallery || document.activeElement === document.body) opener?.focus({preventScroll: true});
    activeGallery = undefined;
    refreshAnimation();
  });

  const views = {
    radar: {image: 'assets/research/projects/rbmap-hero.webp', video: 'assets/research/projects/rbmap.mp4', alt: 'RBMap’s radar occupancy field and the sensor trajectory in a hallway'},
    lidar: {image: 'assets/research/rbmap-lidar.webp', video: 'assets/research/rbmap-lidar.mp4', alt: 'LiDAR reference geometry and the sensor trajectory in the same hallway'}
  };
  for (const button of $$('[data-mode]')) button.addEventListener('click', () => {
    if (button.getAttribute('aria-pressed') === 'true') return;
    const view = views[button.dataset.mode];
    const time = player.currentTime;
    const playing = !player.paused;
    for (const other of $$('[data-mode]', compare)) {
      other.setAttribute('aria-pressed', String(other === button));
    }
    player.onloadedmetadata = () => {
      player.currentTime = Math.min(time, player.duration);
      if (playing) player.play().catch(() => {});
      player.onloadedmetadata = null;
    };
    player.preload = 'auto';
    player.poster = view.image;
    player.src = view.video;
    player.load();
    $('.dialog-details p').textContent = view.alt + '.';
  });

  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting && observedFrame === entry.target) stopPreview();
    }
  });
  const portraitHover = matchMedia('(hover: hover) and (pointer: fine)');
  for (const link of $$('.paper-media, .portrait, .film-card')) {
    const portrait = link.matches('.portrait');
    const project = link.matches('.film-card');
    const gallery = link.closest('.paper-gallery');
    const scale = gallery && galleries.has(gallery) ? 2.5 : 3;
    function placeZoom() {
      const canZoom = project ? hover.matches && !reduced.matches : (portrait ? portraitHover : zoomMedia).matches;
      if (!canZoom || dialog.open || link.closest('.is-dragging') || (!project && link.tabIndex === -1)) return;
      dismissZoom();
      const box = (project ? $('.media-frame', link) : link).getBoundingClientRect();
      const poster = $('img', link);
      const ratio = Number(poster.getAttribute('width')) / Number(poster.getAttribute('height'));
      const width = portrait ? Math.min(320, box.width * 2, innerWidth - 16, innerHeight - 16)
        : Math.min(box.width * scale, innerWidth - 16, (innerHeight - 20) * ratio);
      if (width <= box.width) return;
      const height = width / ratio;
      const top = Math.max(8, Math.min(innerHeight - height - 8, box.top + (box.height - height) / 2));
      enlarged = link;
      link.dataset.enlarged = '';
      const left = Math.max(8, Math.min(innerWidth - width - 8, box.left + (box.width - width) / 2));
      link.style.setProperty('--peek-x', left + 'px');
      link.style.setProperty('--peek-y', top + 'px');
      link.style.setProperty('--peek-w', width + 'px');
      link.style.setProperty('--peek-h', height + 'px');
    }
    link.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') placeZoom(); });
    link.addEventListener('focus', () => { if (link.matches(':focus-visible')) placeZoom(); });
    for (const event of ['pointerleave', 'blur']) link.addEventListener(event, () => { if (enlarged === link) dismissZoom(); });
  }
  window.addEventListener('scroll', dismissZoom, {passive: true});
  if (film) film.addEventListener('scroll', () => {
    if (enlarged && film.contains(enlarged)) dismissZoom();
  }, {passive: true});
  $('.profile').addEventListener('scroll', dismissZoom, {passive: true});
  window.addEventListener('resize', dismissZoom);
  for (const link of $$('[data-demo]')) {
    const frame = link.matches('.media-frame') ? link : $('.media-frame', link);
    if (!frame || !$('video', frame)) continue;
    visibility.observe(frame);
    link.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch' && hover.matches) preview(frame); });
    link.addEventListener('pointerleave', () => { if (observedFrame === frame) stopPreview(); });
    link.addEventListener('focus', () => { if (link.matches(':focus-visible')) preview(frame); });
    link.addEventListener('blur', () => { if (observedFrame === frame) stopPreview(); });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopPreview(); player.pause(); }
    refreshAnimation();
  });
  reduced.addEventListener('change', () => {
    reelPaused = reduced.matches;
    if (reelPaused) stopPreview();
    setReelLabel();
    refreshAnimation();
  });

  const themeButton = $('.theme-toggle');
  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const label = dark ? 'Switch to light theme' : 'Switch to dark theme';
    themeButton.setAttribute('aria-label', label);
    themeButton.title = label;
    $('use', themeButton).setAttribute('href', dark ? '#i-moon' : '#i-sun');
    $('meta[name="theme-color"]').content = dark ? '#000000' : '#ffffff';
  }
  let savedTheme;
  try { savedTheme = localStorage.getItem('research-theme'); } catch {}
  setTheme(savedTheme === 'dark');
  themeButton.addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme !== 'dark');
    try { localStorage.setItem('research-theme', document.documentElement.dataset.theme); } catch {}
  });

  const navigation = $('#navigation');
  const navLinks = $$('a', navigation);
  function markLocation() {
    let active = navLinks[0];
    if (window.scrollY > 2) {
      const threshold = Math.min(window.innerHeight * .22, 150);
      for (const link of navLinks) {
        if ($(link.hash).getBoundingClientRect().top <= threshold) active = link;
      }
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) active = navLinks[navLinks.length - 1];
    }
    for (const link of navLinks) {
      if (link === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  markLocation();
  window.addEventListener('scroll', markLocation, {passive: true});

})();
