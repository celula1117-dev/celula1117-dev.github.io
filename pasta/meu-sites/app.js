/* ==========================================================================
   celula1117.dev — Blog Runtime
   Hash router, search/filter, safe syntax highlighter, bookmarks, TOC & ⌘K
   ========================================================================== */

(function () {
  'use strict';

  const CONFIG = window.SITE_CONFIG;
  const POSTS = window.POSTS || [];
  const NOTES = window.FIELD_NOTES || [];
  const PROJECTS = window.PROJECTS || [];
  const STORAGE_KEY = 'celula1117_dev_saved_posts';

  const mainEl = document.getElementById('main-content');
  const progressEl = document.getElementById('reading-progress');
  const savedCountEl = document.getElementById('saved-count');
  const toastEl = document.getElementById('toast');
  const searchModal = document.getElementById('search-modal');
  const modalInput = document.getElementById('modal-search-input');
  const modalResults = document.getElementById('modal-results');
  const modalCount = document.getElementById('modal-result-count');
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const mobileNav = document.getElementById('mobile-nav');

  let state = {
    query: '',
    category: 'Todos',
    sort: 'recent',
    saved: loadSaved(),
    modalIndex: 0,
    modalItems: [],
  };

  let toastTimer = null;
  let tocObserver = null;

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */
  function loadSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function persistSaved() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...state.saved]));
    } catch {
      /* ignore storage quota issues */
    }
    updateSavedBadge();
  }

  function updateSavedBadge() {
    const count = state.saved.size;
    savedCountEl.textContent = String(count);
    savedCountEl.classList.toggle('is-zero', count === 0);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInlineCode(text) {
    return escapeHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function formatDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    return `${String(d).padStart(2, '0')} ${months[m - 1]} ${y}`;
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 2200);
  }

  function getCategories() {
    return ['Todos', ...new Set(POSTS.map((p) => p.category))];
  }

  function totalReadMinutes() {
    return POSTS.reduce((sum, p) => sum + p.readTime, 0);
  }

  /* ------------------------------------------------------------------------
     Lightweight XSS-Safe Syntax Highlighter
     ------------------------------------------------------------------------ */
  const KEYWORDS = {
    go: /\b(package|import|type|struct|interface|func|return|if|else|for|range|select|case|default|defer|go|var|const|make|chan|break|error|context|string|int64|any)\b/,
    typescript: /\b(export|async|await|function|interface|type|const|let|var|if|else|return|throw|new|import|from|Promise|unknown|number|string)\b/,
    sql: /\b(CREATE|INDEX|CONCURRENTLY|ON|INCLUDE|WHERE|IN|EXPLAIN|ANALYZE|BUFFERS|VERBOSE|SELECT|FROM|AND|OR|ORDER|BY|DESC|ASC|LIMIT|INSERT|INTO|VALUES|CONFLICT|DO|NOTHING|RETURNING)\b/i,
    yaml: /\b(true|false|null)\b/,
  };

  function highlightCode(code, lang) {
    const kwRegex = KEYWORDS[lang] || KEYWORDS.typescript;
    const isSql = lang === 'sql';
    const isYaml = lang === 'yaml';

    const tokenParts = [];
    if (isSql) {
      tokenParts.push('(?<com>--[^\\n]*)');
    } else if (isYaml) {
      tokenParts.push('(?<com>#[^\\n]*)');
    } else {
      tokenParts.push('(?<com>\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)');
    }
    tokenParts.push('(?<str>`[\\s\\S]*?`|\'(?:\\\\.|[^\'\\\\])*\'|"(?:\\\\.|[^"\\\\])*")');
    tokenParts.push('(?<num>\\b\\d+(?:\\.\\d+)?(?:ms|s)?\\b)');
    if (isYaml) {
      tokenParts.push('(?<kw>^[ \\t]*[a-zA-Z0-9_-]+(?=:))');
    } else {
      tokenParts.push(`(?<kw>${kwRegex.source})`);
    }
    tokenParts.push('(?<type>\\b[A-Z][a-zA-Z0-9_]+\\b)');

    const flags = isSql ? 'gm' : isYaml ? 'gm' : 'g';
    const master = new RegExp(tokenParts.join('|'), flags);

    let out = '';
    let lastIndex = 0;
    let match;

    while ((match = master.exec(code)) !== null) {
      if (match.index > lastIndex) {
        out += escapeHtml(code.slice(lastIndex, match.index));
      }
      const g = match.groups || {};
      const val = escapeHtml(match[0]);
      if (g.com) out += `<span class="tok-com">${val}</span>`;
      else if (g.str) out += `<span class="tok-str">${val}</span>`;
      else if (g.kw) out += `<span class="tok-kw">${val}</span>`;
      else if (g.num) out += `<span class="tok-num">${val}</span>`;
      else if (g.type) out += `<span class="tok-type">${val}</span>`;
      else out += val;
      lastIndex = master.lastIndex;
    }

    if (lastIndex < code.length) {
      out += escapeHtml(code.slice(lastIndex));
    }
    return out;
  }

  /* ------------------------------------------------------------------------
     Icons
     ------------------------------------------------------------------------ */
  function bookmarkIcon(filled) {
    return `<svg viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`;
  }

  function searchIcon() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`;
  }

  /* ------------------------------------------------------------------------
     Filtering
     ------------------------------------------------------------------------ */
  function getFilteredPosts(sourcePosts) {
    const q = state.query.trim().toLowerCase();
    const list = sourcePosts.filter((post) => {
      const catOk = state.category === 'Todos' || post.category === state.category;
      if (!catOk) return false;
      if (!q) return true;
      const haystack = [
        post.title,
        post.excerpt,
        post.category,
        ...post.tags,
        ...post.sections.map((s) => s.heading),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    if (state.sort === 'shortest') {
      return [...list].sort((a, b) => a.readTime - b.readTime);
    }
    return [...list].sort((a, b) => (a.date < b.date ? 1 : -1));
  }

  /* ------------------------------------------------------------------------
     Renderers
     ------------------------------------------------------------------------ */
  function renderPostCard(post) {
    const saved = state.saved.has(post.slug);
    return `
      <article class="post-card">
        <a href="#/artigo/${encodeURIComponent(post.slug)}" class="post-card-media" aria-label="Ler ${escapeHtml(post.title)}">
          <img src="${escapeHtml(post.cover)}" alt="${escapeHtml(post.coverAlt)}" loading="lazy" width="640" height="360">
        </a>
        <div class="post-card-body">
          <div class="post-meta-row">
            <span class="meta-category">${escapeHtml(post.category)}</span>
            <span class="meta-dot">·</span>
            <time datetime="${escapeHtml(post.date)}">${formatDate(post.date)}</time>
            <span class="meta-dot">·</span>
            <span>${post.readTime} min</span>
          </div>
          <h3 class="post-card-title">
            <a href="#/artigo/${encodeURIComponent(post.slug)}">${escapeHtml(post.title)}</a>
          </h3>
          <p class="post-card-excerpt">${escapeHtml(post.excerpt)}</p>
          <div class="post-card-footer">
            <div class="tag-list">
              ${post.tags.slice(0, 3).map((t) => `<span>#${escapeHtml(t)}</span>`).join('')}
            </div>
            <button
              type="button"
              class="bookmark-btn ${saved ? 'is-saved' : ''}"
              data-bookmark="${escapeHtml(post.slug)}"
              aria-pressed="${saved ? 'true' : 'false'}"
              aria-label="${saved ? 'Remover dos salvos' : 'Salvar artigo'}"
            >
              ${bookmarkIcon(saved)}
              <span>${saved ? 'Salvo' : 'Salvar'}</span>
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function renderHome() {
    document.title = `${CONFIG.domain} — Engenharia de Software e Arquitetura`;
    const featured = POSTS.find((p) => p.featured) || POSTS[0];
    const featuredSaved = state.saved.has(featured.slug);
    const showFeatured = !state.query.trim() && state.category === 'Todos' && state.sort === 'recent';
    const filtered = getFilteredPosts(POSTS);
    const listToRender = showFeatured
      ? filtered.filter((p) => p.slug !== featured.slug)
      : filtered;

    const categories = getCategories();

    mainEl.innerHTML = `
      <div class="view-enter">
        <section class="hero">
          <div class="container hero-grid">
            <div>
              <div class="hero-identity">
                <img src="${escapeHtml(CONFIG.avatar)}" alt="Detalhe de teclado mecânico escuro com tecla âmbar" class="hero-avatar" width="48" height="48">
                <div class="hero-author-meta">
                  <span class="hero-handle">${escapeHtml(CONFIG.handle)}</span>
                  <span class="hero-role">${escapeHtml(CONFIG.role)}</span>
                </div>
              </div>
              <h1 class="hero-title">${escapeHtml(CONFIG.heroTitle)}</h1>
              <p class="hero-subtitle">${escapeHtml(CONFIG.heroSubtitle)}</p>
              <div class="hero-actions">
                <a href="#artigos" class="btn btn-primary" id="hero-explore-btn">Explorar artigos</a>
                <a href="#/sobre" class="btn btn-secondary">Sobre o autor</a>
                <a href="${escapeHtml(CONFIG.githubUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost">GitHub ↗</a>
              </div>
            </div>

            <aside class="hero-summary" aria-label="Resumo do caderno técnico">
              <div>
                <div class="summary-label">Foco editorial</div>
                <div class="summary-value">
                  Backend, design modular, PostgreSQL, concorrência e observabilidade com código executável e trade-offs explícitos.
                </div>
              </div>
              <div class="summary-stats">
                <div>
                  <span class="stat-num">${POSTS.length}</span>
                  <span class="stat-label">Artigos</span>
                </div>
                <div>
                  <span class="stat-num">${totalReadMinutes()}m</span>
                  <span class="stat-label">Leitura</span>
                </div>
                <div>
                  <span class="stat-num">${PROJECTS.length}</span>
                  <span class="stat-label">Projetos</span>
                </div>
              </div>
            </aside>
          </div>
        </section>

        ${
          showFeatured
            ? `
        <section class="section" aria-labelledby="featured-heading">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title" id="featured-heading">Em destaque</h2>
              <span class="section-meta">${formatDate(featured.date)}</span>
            </div>
            <article class="featured-card">
              <a href="#/artigo/${encodeURIComponent(featured.slug)}" class="featured-media">
                <img src="${escapeHtml(featured.cover)}" alt="${escapeHtml(featured.coverAlt)}" width="640" height="360">
              </a>
              <div class="featured-body">
                <div>
                  <div class="post-meta-row">
                    <span class="meta-category">${escapeHtml(featured.category)}</span>
                    <span class="meta-dot">·</span>
                    <span>${featured.readTime} min de leitura</span>
                  </div>
                  <h3 class="featured-title">
                    <a href="#/artigo/${encodeURIComponent(featured.slug)}">${escapeHtml(featured.title)}</a>
                  </h3>
                  <p class="featured-excerpt">${escapeHtml(featured.excerpt)}</p>
                </div>
                <div class="featured-footer">
                  <a href="#/artigo/${encodeURIComponent(featured.slug)}" class="read-link">
                    Ler artigo completo <span aria-hidden="true">→</span>
                  </a>
                  <button
                    type="button"
                    class="bookmark-btn ${featuredSaved ? 'is-saved' : ''}"
                    data-bookmark="${escapeHtml(featured.slug)}"
                    aria-pressed="${featuredSaved ? 'true' : 'false'}"
                  >
                    ${bookmarkIcon(featuredSaved)}
                    <span>${featuredSaved ? 'Salvo' : 'Salvar'}</span>
                  </button>
                </div>
              </div>
            </article>
          </div>
        </section>`
            : ''
        }

        <section class="section" id="artigos" aria-labelledby="articles-heading">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title" id="articles-heading">${showFeatured ? 'Arquivo recente' : 'Artigos'}</h2>
              <span class="section-meta" id="articles-count">${listToRender.length} ${listToRender.length === 1 ? 'publicação' : 'publicações'}</span>
            </div>

            <div class="toolbar">
              <div class="toolbar-top">
                <div class="inline-search">
                  ${searchIcon()}
                  <label for="inline-search-input" class="sr-only">Filtrar artigos</label>
                  <input
                    type="text"
                    id="inline-search-input"
                    placeholder="Filtrar por título, stack ou conceito..."
                    value="${escapeHtml(state.query)}"
                  >
                  ${
                    state.query
                      ? `<button type="button" class="search-clear" id="clear-search-btn" aria-label="Limpar busca">×</button>`
                      : ''
                  }
                </div>
                <label for="sort-select" class="sr-only">Ordenar artigos</label>
                <select id="sort-select" class="sort-select">
                  <option value="recent" ${state.sort === 'recent' ? 'selected' : ''}>Mais recentes</option>
                  <option value="shortest" ${state.sort === 'shortest' ? 'selected' : ''}>Leitura mais curta</option>
                </select>
              </div>

              <div class="filter-tabs" role="tablist" aria-label="Filtrar por categoria">
                ${categories
                  .map(
                    (cat) => `
                  <button
                    type="button"
                    role="tab"
                    aria-selected="${state.category === cat ? 'true' : 'false'}"
                    class="filter-tab ${state.category === cat ? 'is-active' : ''}"
                    data-category="${escapeHtml(cat)}"
                  >${escapeHtml(cat)}</button>
                `,
                  )
                  .join('')}
              </div>
            </div>

            <div id="posts-container">
              ${
                listToRender.length > 0
                  ? `<div class="posts-grid">${listToRender.map(renderPostCard).join('')}</div>`
                  : `
                  <div class="empty-state">
                    <h3>Nenhum artigo encontrado</h3>
                    <p>Tente outro termo de busca ou volte para a categoria Todos.</p>
                    <button type="button" class="btn btn-secondary" id="reset-filters-btn">Limpar filtros</button>
                  </div>`
              }
            </div>
          </div>
        </section>

        <section class="section" aria-labelledby="notes-heading">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title" id="notes-heading">Notas curtas de engenharia</h2>
              <span class="section-meta">Princípios de campo</span>
            </div>
            <div class="notes-list">
              ${NOTES.map(
                (note) => `
                <div class="note-row">
                  <span class="note-date">${formatDate(note.date)}</span>
                  <p class="note-text"><strong>${escapeHtml(note.title)}.</strong> ${escapeHtml(note.text)}</p>
                  <span class="note-tag">#${escapeHtml(note.tag)}</span>
                </div>
              `,
              ).join('')}
            </div>
          </div>
        </section>
      </div>
    `;

    bindHomeEvents();
    progressEl.style.width = '0%';
  }

  function bindHomeEvents() {
    const searchInput = document.getElementById('inline-search-input');
    const clearBtn = document.getElementById('clear-search-btn');
    const sortSelect = document.getElementById('sort-select');
    const resetBtn = document.getElementById('reset-filters-btn');
    const exploreBtn = document.getElementById('hero-explore-btn');

    if (exploreBtn) {
      exploreBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const target = document.getElementById('artigos');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.query = e.target.value;
        const caret = e.target.selectionStart;
        renderHome();
        const restored = document.getElementById('inline-search-input');
        if (restored) {
          restored.focus();
          restored.setSelectionRange(caret, caret);
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        state.query = '';
        renderHome();
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener('change', (e) => {
        state.sort = e.target.value;
        renderHome();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.query = '';
        state.category = 'Todos';
        state.sort = 'recent';
        renderHome();
      });
    }

    mainEl.querySelectorAll('[data-category]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.category = btn.dataset.category;
        renderHome();
      });
    });

    bindBookmarkButtons();
  }

  function renderArticle(slug) {
    const idx = POSTS.findIndex((p) => p.slug === slug);
    if (idx === -1) {
      mainEl.innerHTML = `
        <div class="container section view-enter">
          <div class="empty-state">
            <h3>Artigo não encontrado</h3>
            <p>O endereço pode ter sido movido ou ainda não publicado em <code>posts.js</code>.</p>
            <a href="#/" class="btn btn-primary">Voltar para artigos</a>
          </div>
        </div>
      `;
      return;
    }

    const post = POSTS[idx];
    const prev = POSTS[idx + 1] || null;
    const next = POSTS[idx - 1] || null;
    const saved = state.saved.has(post.slug);

    document.title = `${post.title} — ${CONFIG.domain}`;

    const sectionsHtml = post.sections
      .map((sec) => {
        const paragraphs = (sec.paragraphs || []).map((p) => `<p>${formatInlineCode(p)}</p>`).join('');
        const list = sec.list
          ? `<ul>${sec.list.map((item) => `<li>${formatInlineCode(item)}</li>`).join('')}</ul>`
          : '';
        const callout = sec.callout
          ? `
            <aside class="callout">
              <div class="callout-title">${escapeHtml(sec.callout.title)}</div>
              <p>${formatInlineCode(sec.callout.text)}</p>
            </aside>`
          : '';
        const codeBlock = sec.code
          ? `
            <div class="code-block">
              <div class="code-header">
                <div class="code-meta">
                  <span class="code-lang">${escapeHtml(sec.code.lang)}</span>
                  ${sec.code.filename ? `<span class="code-filename">${escapeHtml(sec.code.filename)}</span>` : ''}
                </div>
                <button type="button" class="copy-btn" data-copy-code="${escapeHtml(sec.id)}">Copiar</button>
              </div>
              <pre><code>${highlightCode(sec.code.content, sec.code.lang)}</code></pre>
            </div>`
          : '';

        return `
          <section>
            <h2 id="${escapeHtml(sec.id)}">${escapeHtml(sec.heading)}</h2>
            ${paragraphs}
            ${codeBlock}
            ${list}
            ${callout}
          </section>
        `;
      })
      .join('');

    mainEl.innerHTML = `
      <div class="container article-shell view-enter">
        <a href="#/" class="back-link">← Todos os artigos</a>

        <div class="article-layout">
          <article id="article-body">
            <header class="article-header">
              <div class="post-meta-row">
                <span class="meta-category">${escapeHtml(post.category)}</span>
                <span class="meta-dot">·</span>
                <time datetime="${escapeHtml(post.date)}">${formatDate(post.date)}</time>
                <span class="meta-dot">·</span>
                <span>${post.readTime} min de leitura</span>
              </div>
              <h1 class="article-title">${escapeHtml(post.title)}</h1>
              <p class="article-lead">${escapeHtml(post.excerpt)}</p>

              <div class="article-actions-bar">
                <div class="article-author-inline">
                  <img src="${escapeHtml(CONFIG.avatar)}" alt="" width="28" height="28">
                  <span>Por <strong>${escapeHtml(CONFIG.handle)}</strong></span>
                </div>
                <div class="article-btns">
                  <button type="button" class="bookmark-btn" id="share-article-btn">Copiar link</button>
                  <button
                    type="button"
                    class="bookmark-btn ${saved ? 'is-saved' : ''}"
                    data-bookmark="${escapeHtml(post.slug)}"
                    aria-pressed="${saved ? 'true' : 'false'}"
                  >
                    ${bookmarkIcon(saved)}
                    <span>${saved ? 'Salvo' : 'Salvar'}</span>
                  </button>
                </div>
              </div>
            </header>

            <figure class="article-cover">
              <img src="${escapeHtml(post.cover)}" alt="${escapeHtml(post.coverAlt)}" width="1280" height="720">
            </figure>

            <div class="prose">
              ${sectionsHtml}
            </div>

            <nav class="article-nav" aria-label="Navegação entre artigos">
              ${
                prev
                  ? `
                <a href="#/artigo/${encodeURIComponent(prev.slug)}" class="article-nav-card">
                  <span class="article-nav-label">← Anterior</span>
                  <span class="article-nav-title">${escapeHtml(prev.title)}</span>
                </a>`
                  : '<div></div>'
              }
              ${
                next
                  ? `
                <a href="#/artigo/${encodeURIComponent(next.slug)}" class="article-nav-card article-nav-card--next">
                  <span class="article-nav-label">Próximo →</span>
                  <span class="article-nav-title">${escapeHtml(next.title)}</span>
                </a>`
                  : '<div></div>'
              }
            </nav>
          </article>

          <aside class="toc" aria-label="Índice do artigo">
            <h2 class="toc-title">Neste artigo</h2>
            <ul class="toc-list">
              ${post.sections
                .map(
                  (sec, i) => `
                <li>
                  <a href="#${escapeHtml(sec.id)}" class="toc-link ${i === 0 ? 'is-active' : ''}" data-toc-target="${escapeHtml(sec.id)}">
                    ${escapeHtml(sec.heading)}
                  </a>
                </li>`,
                )
                .join('')}
            </ul>
          </aside>
        </div>
      </div>
    `;

    // Code copy handlers
    mainEl.querySelectorAll('[data-copy-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = post.sections.find((s) => s.id === btn.dataset.copyCode);
        if (!sec || !sec.code) return;
        copyText(sec.code.content, () => {
          btn.textContent = 'Copiado';
          btn.classList.add('is-copied');
          setTimeout(() => {
            btn.textContent = 'Copiar';
            btn.classList.remove('is-copied');
          }, 1800);
        });
      });
    });

    // Share link
    const shareBtn = document.getElementById('share-article-btn');
    if (shareBtn) {
      shareBtn.addEventListener('click', () => {
        copyText(window.location.href, () => showToast('Link do artigo copiado'));
      });
    }

    // Smooth TOC jump without breaking hash route
    mainEl.querySelectorAll('[data-toc-target]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const el = document.getElementById(link.dataset.tocTarget);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    bindBookmarkButtons();
    setupTocObserver();
    updateReadingProgress();
  }

  function renderProjects() {
    document.title = `Projetos — ${CONFIG.domain}`;
    progressEl.style.width = '0%';
    mainEl.innerHTML = `
      <div class="container view-enter">
        <header class="page-header">
          <div class="page-eyebrow">Laboratório &amp; Código</div>
          <h1 class="page-title">Projetos</h1>
          <p class="page-subtitle">
            Repositórios, estudos de arquitetura e ferramentas em desenvolvimento. Os cards de exemplo podem ser personalizados facilmente em <code>pasta/meu-sites/posts.js</code>.
          </p>
        </header>

        <div class="projects-grid">
          ${PROJECTS.map(
            (proj) => `
            <article class="project-card">
              <div class="project-top">
                <h2 class="project-name">${escapeHtml(proj.name)}</h2>
                <span class="project-status">${escapeHtml(proj.status)}</span>
              </div>
              <p class="project-desc">${escapeHtml(proj.description)}</p>
              <div class="project-footer">
                <span>${proj.stack.map(escapeHtml).join(' · ')}</span>
                <a href="${escapeHtml(proj.url)}" target="_blank" rel="noopener noreferrer" class="read-link">Ver ↗</a>
              </div>
            </article>
          `,
          ).join('')}
        </div>
      </div>
    `;
  }

  function renderAbout() {
    document.title = `Sobre — ${CONFIG.domain}`;
    progressEl.style.width = '0%';
    mainEl.innerHTML = `
      <div class="container view-enter">
        <header class="page-header">
          <div class="page-eyebrow">Sobre</div>
          <h1 class="page-title">Engenharia sem excesso de ruído</h1>
          <p class="page-subtitle">
            Espaço pessoal de ${escapeHtml(CONFIG.handle)} para documentar decisões técnicas, experimentos com código e aprendizados práticos de arquitetura.
          </p>
        </header>

        <div class="about-grid">
          <div class="prose">
            <h2 id="sobre-este-espaco">Sobre este blog</h2>
            <p>
              Este site vive em <code>/pasta/meu-sites/</code> no repositório público <code>celula1117-dev.github.io</code>. Ele foi construído em HTML5, Vanilla CSS e JavaScript puro — sem etapa de build, sem trackers e com carregamento imediato no GitHub Pages.
            </p>
            <h2 id="como-publicar">Como publicar novos artigos</h2>
            <p>
              Todo o conteúdo fica centralizado em <code>pasta/meu-sites/posts.js</code>. Basta duplicar um objeto dentro de <code>window.POSTS</code>, ajustar título, data, categoria, blocos de código e fazer push para a branch <code>main</code>.
            </p>
            <div class="callout">
              <div class="callout-title">Dica rápida</div>
              <p>Pressione <strong>⌘K</strong> (ou <strong>Ctrl+K</strong> / <strong>/</strong>) em qualquer página para abrir a busca instantânea por artigos, tags e seções.</p>
            </div>
            <h2 id="principios">O que guia a escrita aqui</h2>
            <ul>
              <li>Explicar o <strong>porquê</strong> e os trade-offs, não apenas colar um tutorial.</li>
              <li>Mostrar código que poderia rodar em revisão de PR de verdade.</li>
              <li>Preferir estruturas simples, legíveis e fáceis de operar às 3h da manhã.</li>
            </ul>
          </div>

          <aside class="about-panel">
            <img src="${escapeHtml(CONFIG.avatar)}" alt="Detalhe de teclado mecânico escuro" class="about-avatar" width="72" height="72">
            <div class="hero-handle">${escapeHtml(CONFIG.handle)}</div>
            <div class="hero-role" style="margin-top:4px;">${escapeHtml(CONFIG.role)}</div>

            <div class="stack-group">
              <h3>Tópicos frequentes</h3>
              <div class="stack-items">
                <span>Arquitetura</span>
                <span>Go</span>
                <span>TypeScript</span>
                <span>PostgreSQL</span>
                <span>OpenTelemetry</span>
                <span>Concorrência</span>
              </div>
            </div>

            <div class="stack-group">
              <h3>Links</h3>
              <div style="display:flex; flex-direction:column; gap:10px; font-size:14px;">
                <a href="${escapeHtml(CONFIG.githubUrl)}" target="_blank" rel="noopener noreferrer" class="read-link">Perfil no GitHub ↗</a>
                <a href="${escapeHtml(CONFIG.repoUrl)}" target="_blank" rel="noopener noreferrer" class="read-link">Repositório do blog ↗</a>
              </div>
            </div>
          </aside>
        </div>
      </div>
    `;
  }

  function renderSaved() {
    document.title = `Artigos salvos — ${CONFIG.domain}`;
    progressEl.style.width = '0%';
    const savedPosts = POSTS.filter((p) => state.saved.has(p.slug));
    mainEl.innerHTML = `
      <div class="container view-enter">
        <header class="page-header">
          <div class="page-eyebrow">Lista de leitura local</div>
          <h1 class="page-title">Salvos</h1>
          <p class="page-subtitle">
            Artigos marcados para ler depois. Ficam armazenados localmente no seu navegador via <code>localStorage</code>.
          </p>
        </header>

        ${
          savedPosts.length > 0
            ? `<div class="posts-grid">${savedPosts.map(renderPostCard).join('')}</div>`
            : `
            <div class="empty-state">
              <h3>Sua lista está vazia</h3>
              <p>Clique em <strong>Salvar</strong> em qualquer artigo para guardá-lo aqui.</p>
              <a href="#/" class="btn btn-primary">Ver todos os artigos</a>
            </div>`
        }
      </div>
    `;
    bindBookmarkButtons();
  }

  /* ------------------------------------------------------------------------
     Interactions: Bookmarks, Clipboard, TOC, Reading Progress
     ------------------------------------------------------------------------ */
  function bindBookmarkButtons() {
    mainEl.querySelectorAll('[data-bookmark]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slug = btn.dataset.bookmark;
        const willSave = !state.saved.has(slug);
        if (willSave) {
          state.saved.add(slug);
          showToast('Artigo adicionado aos salvos');
        } else {
          state.saved.delete(slug);
          showToast('Artigo removido dos salvos');
        }
        persistSaved();

        if (window.location.hash === '#/salvos') {
          renderSaved();
          return;
        }

        mainEl.querySelectorAll(`[data-bookmark="${CSS.escape(slug)}"]`).forEach((el) => {
          el.classList.toggle('is-saved', willSave);
          el.setAttribute('aria-pressed', willSave ? 'true' : 'false');
          el.innerHTML = `${bookmarkIcon(willSave)}<span>${willSave ? 'Salvo' : 'Salvar'}</span>`;
        });
      });
    });
  }

  function copyText(text, onDone) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(onDone).catch(() => fallbackCopy(text, onDone));
    } else {
      fallbackCopy(text, onDone);
    }
  }

  function fallbackCopy(text, onDone) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      onDone();
    } finally {
      document.body.removeChild(ta);
    }
  }

  function updateActiveToc() {
    const headings = Array.from(mainEl.querySelectorAll('.prose h2[id]'));
    if (!headings.length) return;
    const offset = 140;
    let activeId = headings[0].id;
    for (const h of headings) {
      if (h.getBoundingClientRect().top <= offset) {
        activeId = h.id;
      }
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40) {
      activeId = headings[headings.length - 1].id;
    }
    mainEl.querySelectorAll('[data-toc-target]').forEach((a) => {
      a.classList.toggle('is-active', a.dataset.tocTarget === activeId);
    });
  }

  function setupTocObserver() {
    if (tocObserver) tocObserver.disconnect();
    tocObserver = null;
    updateActiveToc();
  }

  function updateReadingProgress() {
    const article = document.getElementById('article-body');
    if (!article) {
      progressEl.style.width = '0%';
      return;
    }
    const total = Math.max(1, article.offsetHeight - window.innerHeight * 0.6);
    const scrolled = Math.max(0, window.scrollY - article.offsetTop + 60);
    const pct = Math.min(100, Math.round((scrolled / total) * 100));
    progressEl.style.width = `${pct}%`;
    updateActiveToc();
  }

  /* ------------------------------------------------------------------------
     Command Search Modal
     ------------------------------------------------------------------------ */
  function buildSearchIndex() {
    return [
      ...POSTS.map((p) => ({
        title: p.title,
        meta: `${p.category} · ${p.readTime} min · ${formatDate(p.date)}`,
        kind: 'Artigo',
        href: `#/artigo/${encodeURIComponent(p.slug)}`,
        keywords: `${p.title} ${p.excerpt} ${p.category} ${p.tags.join(' ')}`.toLowerCase(),
      })),
      { title: 'Todos os artigos', meta: 'Página inicial', kind: 'Página', href: '#/', keywords: 'inicio home artigos blog' },
      { title: 'Projetos', meta: 'Repositórios e estudos', kind: 'Página', href: '#/projetos', keywords: 'projetos codigo lab github' },
      { title: 'Sobre o blog', meta: 'Bio e como publicar', kind: 'Página', href: '#/sobre', keywords: 'sobre autor contato publicar' },
      { title: 'Artigos salvos', meta: 'Lista de leitura local', kind: 'Página', href: '#/salvos', keywords: 'salvos favoritos leitura' },
    ];
  }

  function renderModalResults(query) {
    const q = query.trim().toLowerCase();
    const index = buildSearchIndex();
    const items = q ? index.filter((item) => item.keywords.includes(q)) : index;
    state.modalItems = items;
    state.modalIndex = 0;

    modalCount.textContent = `${items.length} ${items.length === 1 ? 'resultado' : 'resultados'}`;

    if (!items.length) {
      modalResults.innerHTML = `<div style="padding:28px 16px; text-align:center; color:var(--text-muted); font-size:14px;">Nenhum resultado para "${escapeHtml(query)}".</div>`;
      return;
    }

    modalResults.innerHTML = items
      .map(
        (item, i) => `
        <button
          type="button"
          class="modal-item ${i === 0 ? 'is-selected' : ''}"
          role="option"
          aria-selected="${i === 0 ? 'true' : 'false'}"
          data-modal-href="${escapeHtml(item.href)}"
          data-modal-idx="${i}"
        >
          <div>
            <div class="modal-item-title">${escapeHtml(item.title)}</div>
            <div class="modal-item-meta">${escapeHtml(item.meta)}</div>
          </div>
          <span class="modal-item-kind">${escapeHtml(item.kind)}</span>
        </button>
      `,
      )
      .join('');

    modalResults.querySelectorAll('[data-modal-href]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeSearchModal();
        window.location.hash = btn.dataset.modalHref;
      });
    });
  }

  function moveModalSelection(delta) {
    if (!state.modalItems.length) return;
    state.modalIndex = (state.modalIndex + delta + state.modalItems.length) % state.modalItems.length;
    const buttons = modalResults.querySelectorAll('[data-modal-idx]');
    buttons.forEach((btn, i) => {
      const active = i === state.modalIndex;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      if (active) btn.scrollIntoView({ block: 'nearest' });
    });
  }

  function openSearchModal() {
    searchModal.hidden = false;
    modalInput.value = '';
    renderModalResults('');
    setTimeout(() => modalInput.focus(), 10);
  }

  function closeSearchModal() {
    searchModal.hidden = true;
  }

  /* ------------------------------------------------------------------------
     Router
     ------------------------------------------------------------------------ */
  function setActiveNav(key) {
    document.querySelectorAll('[data-nav]').forEach((link) => {
      link.classList.toggle('is-active', link.dataset.nav === key);
    });
  }

  function route() {
    if (tocObserver) {
      tocObserver.disconnect();
      tocObserver = null;
    }

    mobileNav.classList.remove('is-open');
    mobileMenuBtn.setAttribute('aria-expanded', 'false');

    const rawHash = window.location.hash || '#/';
    const clean = rawHash.replace(/^#/, '');

    if (clean === '/' || clean === '' || clean === 'artigos') {
      setActiveNav('home');
      renderHome();
      if (clean !== 'artigos') window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    if (clean.startsWith('/artigo/')) {
      const slug = decodeURIComponent(clean.replace('/artigo/', ''));
      setActiveNav('home');
      renderArticle(slug);
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    if (clean === '/projetos') {
      setActiveNav('projetos');
      renderProjects();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    if (clean === '/sobre') {
      setActiveNav('sobre');
      renderAbout();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    if (clean === '/salvos') {
      setActiveNav('salvos');
      renderSaved();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    setActiveNav('home');
    renderHome();
  }

  /* ------------------------------------------------------------------------
     Global Listeners
     ------------------------------------------------------------------------ */
  window.addEventListener('hashchange', route);
  window.addEventListener('scroll', updateReadingProgress, { passive: true });

  document.getElementById('open-search-btn').addEventListener('click', openSearchModal);
  document.getElementById('close-search-btn').addEventListener('click', closeSearchModal);
  document.getElementById('scroll-top-btn').addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  mobileMenuBtn.addEventListener('click', () => {
    const open = mobileNav.classList.toggle('is-open');
    mobileMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  searchModal.addEventListener('click', (e) => {
    if (e.target === searchModal) closeSearchModal();
  });

  modalInput.addEventListener('input', (e) => renderModalResults(e.target.value));

  document.addEventListener('keydown', (e) => {
    const isMetaK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
    if (isMetaK) {
      e.preventDefault();
      if (searchModal.hidden) openSearchModal();
      else closeSearchModal();
      return;
    }

    if (e.key === '/' && searchModal.hidden && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      e.preventDefault();
      openSearchModal();
      return;
    }

    if (!searchModal.hidden) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSearchModal();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveModalSelection(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveModalSelection(-1);
      } else if (e.key === 'Enter' && state.modalItems[state.modalIndex]) {
        e.preventDefault();
        const target = state.modalItems[state.modalIndex].href;
        closeSearchModal();
        window.location.hash = target;
      }
    }
  });

  // Boot
  updateSavedBadge();
  route();
})();
