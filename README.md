# celula1117.dev

Blog pessoal técnico focado em engenharia de software, arquitetura de sistemas, bancos de dados, concorrência e código em produção.

## Estrutura do repositório

```text
.
├── .nojekyll
├── index.html                  # Redirecionamento automático para ./pasta/meu-sites/
└── pasta/
    └── meu-sites/
        ├── index.html          # Estrutura semântica e views do blog
        ├── styles.css          # Sistema de design escuro técnico (Vanilla CSS)
        ├── posts.js            # Artigos, projetos e metadados (fácil de editar)
        ├── app.js              # Roteamento por hash, busca ⌘K, highlight de código, favoritos e TOC
        └── assets/             # Capas editoriais e avatar otimizados
```

## Publicar um novo artigo

1. Abra `pasta/meu-sites/posts.js`.
2. Adicione um novo objeto ao array `POSTS` seguindo o mesmo formato (`slug`, `title`, `excerpt`, `date`, `readTime`, `category`, `tags`, `cover`, `sections`).
3. Faça commit e push para `main`.

## Publicação

Configurado para GitHub Pages em `https://celula1117-dev.github.io/`.
