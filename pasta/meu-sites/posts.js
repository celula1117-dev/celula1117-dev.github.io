/* ==========================================================================
   Dados do blog — edite este arquivo para publicar novos artigos ou projetos.
   ========================================================================== */

window.SITE_CONFIG = {
  handle: 'celula1117-dev',
  domain: 'celula1117.dev',
  role: 'Engenharia de Software · Sistemas & Arquitetura',
  heroTitle: 'Código, arquitetura e sistemas que aguentam produção.',
  heroSubtitle:
    'Notas práticas de engenharia sobre design modular, bancos de dados relacionais, concorrência, sistemas distribuídos e decisões reais de trade-off.',
  githubUrl: 'https://github.com/celula1117-dev',
  repoUrl: 'https://github.com/celula1117-dev/celula1117-dev.github.io',
  avatar: './assets/avatar.jpg',
};

window.POSTS = [
  {
    slug: 'monolito-modular-antes-de-microsservicos',
    title: 'Monólito modular antes de microsserviços: fronteiras que realmente escalam',
    excerpt:
      'Como isolar domínios por contratos explícitos dentro de um único deploy, preservando velocidade de entrega sem abrir mão de autonomia futura.',
    date: '2026-12-18',
    readTime: 11,
    category: 'Arquitetura',
    tags: ['arquitetura', 'go', 'modulos', 'ddd'],
    cover: './assets/featured-architecture.jpg',
    coverAlt: 'Módulos geométricos escuros em alumínio anodizado representando arquitetura modular',
    featured: true,
    sections: [
      {
        id: 'custo-oculto-da-rede',
        heading: 'O custo oculto de quebrar cedo demais',
        paragraphs: [
          'Microsserviços resolvem um problema organizacional antes de resolver um problema técnico. Quando um time pequeno distribui o domínio em cinco ou seis repositórios antes de entender onde as fronteiras realmente ficam, cada mudança simples vira uma coordenação entre deploys, contratos de API, retries e falhas parciais.',
          'Em um monólito modular, a unidade de deploy continua única, mas a regra de dependência é tratada com o mesmo rigor de serviços independentes: módulos só conversam por interfaces públicas, nunca acessam tabelas internas de outro domínio e mantêm eventos de integração explícitos.',
        ],
        callout: {
          title: 'Regra prática',
          text: 'Se dois módulos sempre mudam no mesmo pull request, eles ainda não são duas fronteiras independentes. Deixe o acoplamento visível antes de colocá-lo atrás de HTTP.',
        },
      },
      {
        id: 'contratos-por-interface',
        heading: 'Isolando módulos por contratos explícitos',
        paragraphs: [
          'O ponto-chave é impedir importações arbitrárias entre pacotes internos. Em Go, o próprio compilador ajuda quando você coloca a lógica em `internal/` e expõe somente uma fachada mínima e tipos imutáveis na borda do módulo.',
        ],
        code: {
          lang: 'go',
          filename: 'internal/billing/ports.go',
          content: `package billing

import "context"

// ChargeRequest representa o contrato mínimo aceito por billing.
// Nenhum tipo de ORM ou modelo de outro domínio atravessa esta borda.
type ChargeRequest struct {
\tOrderID        string
\tCustomerID     string
\tAmountCents    int64
\tIdempotencyKey string
}

type ChargeResult struct {
\tChargeID string
\tStatus   string
}

type Gateway interface {
\tCreateCharge(ctx context.Context, req ChargeRequest) (ChargeResult, error)
}`,
        },
      },
      {
        id: 'quando-extrair',
        heading: 'Sinais concretos para extrair um serviço',
        paragraphs: [
          'Extrair um módulo depois que a fronteira já está estável é mecânico: troca-se o adaptador em memória por um cliente gRPC ou fila assíncrona, mantendo o domínio intacto.',
        ],
        list: [
          'Perfil de recursos incompatível (ex.: processamento de vídeo ou ML disputando CPU com APIs transacionais).',
          'Cadência de deploy genuinamente independente entre squads distintos.',
          'Requisitos isolados de segurança, conformidade ou residência de dados.',
          'Necessidade comprovada de escalonamento horizontal seletivo sob carga real.',
        ],
      },
    ],
  },
  {
    slug: 'indices-compostos-e-explain-analyze-postgresql',
    title: 'Índices compostos e EXPLAIN ANALYZE no PostgreSQL sem adivinhação',
    excerpt:
      'Ordem das colunas, índices parciais e leitura objetiva de planos de execução para cortar latência de queries críticas em ordens de grandeza.',
    date: '2026-12-09',
    readTime: 9,
    category: 'Bancos de Dados',
    tags: ['postgresql', 'sql', 'performance', 'indices'],
    cover: './assets/cover-database.jpg',
    coverAlt: 'Camadas de vidro fumê empilhadas com reflexos âmbar evocando índices em camadas',
    featured: false,
    sections: [
      {
        id: 'ordem-importa',
        heading: 'Por que a ordem das colunas muda tudo',
        paragraphs: [
          'Um índice B-Tree composto `(a, b, c)` organiza as chaves primeiro por `a`, depois por `b` dentro de cada valor de `a`, e por fim por `c`. Uma consulta que filtra por igualdade em `tenant_id` e por intervalo em `created_at` aproveita muito mais o índice `(tenant_id, created_at)` do que o inverso.',
          'Colunas filtradas com igualdade (`=`) costumam vir antes de colunas filtradas com faixa (`>`, `<`, `BETWEEN`) ou usadas em `ORDER BY`.',
        ],
        code: {
          lang: 'sql',
          filename: 'migrations/0042_orders_feed_index.sql',
          content: `-- Índice parcial: indexa apenas pedidos ativos e evita inchar a B-Tree
CREATE INDEX CONCURRENTLY idx_orders_tenant_pending_created
ON orders (tenant_id, created_at DESC)
INCLUDE (total_cents, currency)
WHERE status IN ('pending', 'processing');

-- Validação real com buffers lidos do disco vs cache
EXPLAIN (ANALYZE, BUFFERS, VERBOSE)
SELECT id, total_cents, currency, created_at
FROM orders
WHERE tenant_id = 't_9481'
  AND status IN ('pending', 'processing')
ORDER BY created_at DESC
LIMIT 25;`,
        },
      },
      {
        id: 'lendo-buffers',
        heading: 'Olhe para shared hit e read, não apenas para o custo estimado',
        paragraphs: [
          'O número `cost=` do planner é relativo e útil para comparar planos, mas o que determina latência previsível em produção são os blocos efetivamente lidos. Um `Index Only Scan` com `Heap Fetches: 0` elimina idas aleatórias à tabela principal.',
        ],
        callout: {
          title: 'Trade-off de escrita',
          text: 'Cada índice extra desacelera INSERTs e UPDATEs (além de aumentar WAL e pressão de autovacuum). Meça a relação entre leituras economizadas e custo de escrita antes de indexar tudo.',
        },
      },
    ],
  },
  {
    slug: 'idempotencia-em-apis-de-pagamento-e-webhooks',
    title: 'Idempotência em APIs: garantindo execução única em redes não confiáveis',
    excerpt:
      'Timeouts acontecem depois do servidor já ter gravado a transação. Veja como combinar chaves de idempotência, locks transacionais e outbox.',
    date: '2026-11-27',
    readTime: 10,
    category: 'Sistemas Distribuídos',
    tags: ['apis', 'idempotencia', 'typescript', 'resiliencia'],
    cover: './assets/cover-distributed.jpg',
    coverAlt: 'Nós cerâmicos pretos conectados por hastes de latão escovado sobre ardósia',
    featured: false,
    sections: [
      {
        id: 'problema-do-retry',
        heading: 'O timeout não garante que a operação falhou',
        paragraphs: [
          'Em qualquer sistema distribuído, o cliente nunca sabe se uma perda de conexão ocorreu antes do servidor receber o request ou depois de já ter commitado a alteração. Retries sem idempotência transformam instabilidade de rede em cobranças duplicadas e pedidos fantasmas.',
          'A solução robusta exige que a chave de idempotência faça parte da mesma transação de banco que altera o estado de negócio — nunca apenas em um cache Redis desacoplado.',
        ],
        code: {
          lang: 'typescript',
          filename: 'src/payments/executeIdempotent.ts',
          content: `interface StoredResponse {
  status: number;
  body: unknown;
}

export async function executeIdempotent<T>(
  tx: DatabaseTx,
  key: string,
  payloadHash: string,
  handler: () => Promise<T>,
): Promise<StoredResponse> {
  // Reserva atômica: evita race condition entre dois retries simultâneos
  const inserted = await tx.query(
    \`INSERT INTO idempotency_keys (key, request_hash, state)
     VALUES ($1, $2, 'in_progress')
     ON CONFLICT (key) DO NOTHING
     RETURNING key\`,
    [key, payloadHash],
  );

  if (inserted.rowCount === 0) {
    const existing = await tx.findIdempotencyKey(key);
    if (existing.request_hash !== payloadHash) {
      throw new Error('Idempotency key reutilizada com payload diferente');
    }
    return { status: existing.response_status, body: existing.response_body };
  }

  const result = await handler();
  await tx.saveIdempotencyResponse(key, 200, result);
  return { status: 200, body: result };
}`,
        },
      },
      {
        id: 'hash-do-payload',
        heading: 'Valide sempre o hash do corpo da requisição',
        paragraphs: [
          'Se um cliente reutilizar acidentalmente a mesma `Idempotency-Key` com um valor diferente, retornar a resposta antiga silenciosamente mascara um bug grave. Rejeitar com `422` ou `409` protege integridade financeira e acelera o diagnóstico.',
        ],
      },
    ],
  },
  {
    slug: 'observabilidade-pratica-opentelemetry-traces',
    title: 'Observabilidade prática: traces que encurtam incidentes em vez de gerar ruído',
    excerpt:
      'Como estruturar logs JSON correlacionados, spans úteis e métricas RED sem explodir a fatura de telemetria nem a cardinalidade.',
    date: '2026-11-12',
    readTime: 8,
    category: 'Observabilidade',
    tags: ['opentelemetry', 'tracing', 'sre', 'go'],
    cover: './assets/cover-observability.jpg',
    coverAlt: 'Prismas ópticos pretos atravessados por um feixe fino de luz âmbar',
    featured: false,
    sections: [
      {
        id: 'spans-com-contexto',
        heading: 'Instrumente fronteiras, não cada função',
        paragraphs: [
          'Criar spans para funções puras em memória só aumenta overhead e polui o flamegraph. O valor real do distributed tracing aparece nas bordas de I/O: entrada HTTP/gRPC, queries SQL, chamadas externas e publicação/consumo de filas.',
        ],
        code: {
          lang: 'yaml',
          filename: 'otel-collector-config.yaml',
          content: `processors:
  batch:
    timeout: 2s
    send_batch_size: 512
  tail_sampling:
    decision_wait: 5s
    policies:
      - name: errors-always
        type: status_code
        status_code: { status_codes: [ERROR] }
      - name: slow-requests
        type: latency
        latency: { threshold_ms: 800 }
      - name: baseline-sample
        type: probabilistic
        probabilistic: { sampling_percentage: 5 }

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [tail_sampling, batch]
      exporters: [otlp/backend]`,
        },
      },
      {
        id: 'cardinalidade',
        heading: 'Separe métricas de atributos de trace',
        paragraphs: [
          'Nunca coloque `user_id`, `order_id` ou UUIDs em labels de métricas Prometheus: isso explode a cardinalidade e derruba seu servidor de métricas. Esses identificadores pertencem aos atributos de spans e logs estruturados.',
        ],
        callout: {
          title: 'Checklist de incidente',
          text: 'Se uma linha de log não carrega `trace_id`, `service` e uma mensagem orientativa (não redundante), ela dificilmente ajudará às 3h da manhã.',
        },
      },
    ],
  },
  {
    slug: 'concorrencia-estruturada-e-backpressure-em-go',
    title: 'Concorrência estruturada e backpressure em pipelines de alto throughput',
    excerpt:
      'Por que disparar goroutines sem limite derruba dependências downstream — e como aplicar worker pools previsíveis com cancelamento limpo.',
    date: '2026-10-29',
    readTime: 10,
    category: 'Concorrência',
    tags: ['go', 'concorrencia', 'throughput', 'sistemas'],
    cover: './assets/cover-concurrency.jpg',
    coverAlt: 'Eixos paralelos de titânio escuro e bronze escovado alinhados com precisão',
    featured: false,
    sections: [
      {
        id: 'sem-goroutines-infinitas',
        heading: 'Paralelismo sem limite é só um DDoS interno',
        paragraphs: [
          'Criar uma goroutine por evento em uma fila parece barato até o banco de dados ou API externa ficar 200ms mais lenta. Em segundos, milhares de requisições se acumulam em voo, estourando memória e multiplicando retries em cascata.',
          'Concorrência saudável combina dois ingredientes: um semáforo/pool com teto explícito e propagação rigorosa de `context.Context` para cancelar trabalho inútil assim que o caller desiste.',
        ],
        code: {
          lang: 'go',
          filename: 'internal/worker/pool.go',
          content: `package worker

import (
\t"context"
\t"sync"
)

func ProcessBounded[T any](
\tctx context.Context,
\titems []T,
\tmaxWorkers int,
\tfn func(context.Context, T) error,
) error {
\tctx, cancel := context.WithCancel(ctx)
\tdefer cancel()

\tsem := make(chan struct{}, maxWorkers)
\tvar wg sync.WaitGroup
\terrCh := make(chan error, 1)

\tfor _, item := range items {
\t\tselect {
\t\tcase <-ctx.Done():
\t\t\tbreak
\t\tcase sem <- struct{}{}:
\t\t}

\t\twg.Add(1)
\t\tgo func(v T) {
\t\t\tdefer wg.Done()
\t\t\tdefer func() { <-sem }()

\t\t\tif err := fn(ctx, v); err != nil {
\t\t\t\tselect {
\t\t\t\tcase errCh <- err:
\t\t\t\t\tcancel()
\t\t\t\tdefault:
\t\t\t\t}
\t\t\t}
\t\t}(item)
\t}

\twg.Wait()
\tselect {
\tcase err := <-errCh:
\t\treturn err
\tdefault:
\t\treturn ctx.Err()
\t}
}`,
        },
      },
      {
        id: 'timeouts-em-tudo',
        heading: 'Configure deadlines antes da primeira linha de tráfego',
        paragraphs: [
          'Um cliente HTTP sem timeout explícito e uma pool de conexões sem limite transformam qualquer degradação externa em falha total do seu processo. Meça sempre a saturação do pool (`in_use / max_workers`) como métrica de alerta antecipado.',
        ],
      },
    ],
  },
];

window.FIELD_NOTES = [
  {
    date: '2026-12-20',
    title: 'Simplicidade operacional vence elegância teórica',
    text: 'Se um padrão arquitetural não reduz bugs nem acelera mudanças nos próximos 6 meses, é apenas abstração antecipada.',
    tag: 'arquitetura',
  },
  {
    date: '2026-12-03',
    title: 'Toda fila precisa de DLQ e plano de reprocessamento',
    text: 'Mensagens envenenadas acontecem. Sem dead-letter queue e script idempotente de replay, a fila trava exatamente no pico.',
    tag: 'mensageria',
  },
  {
    date: '2026-11-18',
    title: 'Logs são para contexto, métricas são para alerta',
    text: 'Alarme baseado em grep de log custa caro e falha em silêncio; use taxas de erro e latência p95/p99 com SLO claro.',
    tag: 'sre',
  },
];

window.PROJECTS = [
  {
    name: 'celula1117-dev.github.io',
    status: 'Ativo',
    description:
      'Este blog técnico estático feito em HTML, Vanilla CSS e JavaScript puro — busca instantânea (⌘K), syntax highlighting próprio, favoritos locais e leitura confortável.',
    stack: ['HTML5', 'CSS3', 'JavaScript', 'GitHub Pages'],
    url: 'https://github.com/celula1117-dev/celula1117-dev.github.io',
  },
  {
    name: 'pg-explain-notes',
    status: 'Template',
    description:
      'Coleção de exemplos de migrações, índices parciais e consultas de diagnóstico para analisar planos de execução e bloat no PostgreSQL.',
    stack: ['PostgreSQL', 'SQL', 'Performance'],
    url: 'https://github.com/celula1117-dev',
  },
  {
    name: 'go-resilient-http',
    status: 'Template',
    description:
      'Estudo de client HTTP em Go com timeouts granulares, backoff exponencial com jitter, circuit breaker e propagação de trace context.',
    stack: ['Go', 'OpenTelemetry', 'Resiliência'],
    url: 'https://github.com/celula1117-dev',
  },
  {
    name: 'outbox-relay-demo',
    status: 'Template',
    description:
      'Implementação de referência do padrão Transactional Outbox garantindo entrega consistente entre banco relacional e mensageria.',
    stack: ['TypeScript', 'PostgreSQL', 'Eventos'],
    url: 'https://github.com/celula1117-dev',
  },
];
