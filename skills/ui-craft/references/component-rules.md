# Regras de componentes, feedback e mobile

Guia de decisão: **qual componente usar em cada situação**. Consulte antes de escolher um controle ou um tipo de feedback. Entre parênteses, o componente do shadcn/ui correspondente.

## Sumário
1. Botão: os seis estados
2. Breadcrumbs
3. Formulários: campos e escolha do controle
4. Navegação de conteúdo: abas, accordion, dropdown menu, badges
5. Camadas e feedback: tooltip x popover, modal x toast, inline x toast
6. Carregamento: skeleton x spinner
7. Mensagens de erro e telas de erro
8. Telas com conteúdo dinâmico
9. Mobile

---

## 1. Botão: os seis estados
Todo botão tem os seis estados. Defina-os na variante (`cva`) do `Button`, não em cada uso.

| Estado | Regra |
|---|---|
| Repouso | Cor de marca (`bg-primary`) no primário; neutro nos demais |
| Hover | **Cor da marca**: primário usa a marca levemente clareada (`hover:bg-primary/90`); secundário/outline/ghost passam a mostrar a marca (borda, texto ou fundo suave) |
| Active | **Escurece** em relação ao hover (token `--primary-active`) |
| Focus visível | `:focus-visible` com **anel de 2 px e offset de 3 px**, cor `ring`; só no foco por teclado |
| Disabled | Opacidade reduzida (`opacity-50`) e **cursor bloqueado** (`cursor-not-allowed`); sem ação ao clicar |
| Loading | **Spinner** dentro do botão e **botão travado** (sem novos cliques), `aria-busy="true"`, rótulo de progresso ("Salvando…") |

Token e variante:
```css
:root {
  --primary-active: color-mix(in oklab, var(--primary) 82%, black);
}
@theme inline {
  --color-primary-active: var(--primary-active);
}
```
```tsx
// button.tsx: base da cva
"inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors " +
"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
"focus-visible:ring-offset-[3px] focus-visible:ring-offset-background " +
"disabled:cursor-not-allowed disabled:opacity-50"

// variante default
"bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary-active"
// variante outline
"border border-border bg-background hover:border-primary hover:text-primary active:bg-primary/15"

// uso com loading
<button disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
  {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
  {children}
</button>
```
Cuidados:
- O `Button` padrão do shadcn traz `disabled:pointer-events-none`, que **impede** o cursor bloqueado de aparecer. Remova essa classe.
- Se o botão "pular" de largura ao entrar em loading, fixe um `min-w` ou mantenha o rótulo.
- Teste clique duplo rápido no envio: a ação não pode disparar duas vezes.

## 2. Breadcrumbs
- **Toda página interna** (qualquer uma que não seja a Home) tem breadcrumbs, acima do `h1`: `Home › Seção › Página atual` (`breadcrumb`).
- O último item é a página atual: sem link, com `aria-current="page"`. Os demais são links reais.
- No mobile, abrevie caminhos longos com reticências no meio (`BreadcrumbEllipsis`) em vez de quebrar linha ou estourar a largura.
- Nome do breadcrumb = título da página ou do item de menu correspondente; sem rótulos diferentes para o mesmo lugar.

## 3. Formulários

### Todo input tem placeholder, label e helper/error text
- **Label**: sempre visível, acima do campo, ligada por `htmlFor`/`id`. Nunca só placeholder.
- **Placeholder**: um exemplo do formato esperado ("voce@email.com", "00000-000"), não instrução nem substituto do label.
- **Helper text**: linha curta abaixo do campo, sempre visível, ligada por `aria-describedby`.
- **Error text**: no lugar do helper (ou logo abaixo), colado ao campo, dizendo o que corrigir ("Informe um CEP com 8 dígitos"); `aria-invalid="true"` e ícone junto com a cor. Some assim que o problema é corrigido.
- Se a versão do shadcn tiver os componentes `Field` (`FieldLabel`, `FieldDescription`, `FieldError`), use-os; senão, `form` + `react-hook-form`.

### Qual controle usar

| Situação | Controle |
|---|---|
| Liga/desliga com **efeito imediato**, sem botão de salvar (ex.: notificações) | **Toggle** (`switch`); aplica na hora e confirma com toast curto ou estado visível |
| Aceite de termos: a escolha só vale **ao enviar** o formulário | **Checkbox**, nunca toggle |
| Filtros em que a pessoa pode **combinar mais de um** (ex.: torra: clara, média, escura) | **Checkboxes** |
| Lista de preferências salva em lote | **Checkboxes** + botão **Salvar** no fim do formulário |
| Escolha única entre **2–3 opções**, todas visíveis (ex.: frequência de entrega) | **Radios** (`radio-group`) com **uma já marcada** |
| Escolha única entre **4–12 opções** simples | **Select** (`select`) |
| Escolha única entre **mais de 12 opções** (ex.: os 27 estados) | **Combobox/autocomplete** com busca por digitação (`popover` + `command`) |
| Escolher **qual ação executar** | **Dropdown menu** (`dropdown-menu`), não select |

Regra de bolso: toggle aplica **agora**; checkbox vale **depois, ao enviar/salvar**. Não misture os dois no mesmo formulário.

## 4. Organização de conteúdo

### Abas x accordion
- **Abas** (`tabs`): os conteúdos são **alternativas do mesmo tipo** e a pessoa olha **um** e decide. Ruim acima de **cinco abas**: passe a outra solução (lista, select, página separada).
- **Accordion** (`accordion`): o conteúdo é **longo**, **vários itens podem ficar abertos ao mesmo tempo** (`type="multiple"`), cada item é **independente** e a pessoa **procura algo específico** (ex.: FAQ).
- Abas mudam o que se vê (um por vez, lado a lado); accordion expande no lugar. Não use accordion para esconder conteúdo essencial.

### Dropdown menu x select
- Menu dropdown: a pessoa escolhe **qual ação executar** (editar, duplicar, excluir).
- Select/combobox: a pessoa escolhe **um valor** para um campo. Ver tabela da seção 3.

### Badges (`badge`)
- Uma palavra curta, no **máximo duas** ("Em produção", "Pendente", "Cancelado").
- Cor sempre acompanhada de texto; mesmo conjunto de cores para o mesmo significado no produto todo.
- Badge informa estado; não é botão nem link.

## 5. Camadas e feedback

### Tooltip x popover
- **Tooltip** (`tooltip`): só **uma frase curta** que explica; **some sozinho** quando o mouse sai. Nunca guarda informação essencial (não existe no toque).
- **Popover** (`popover`): tem **link, botão ou mais de uma linha** de conteúdo; **fica aberto até alguém fechar**.

### Modal x toast
Pergunta única: **a pessoa precisa decidir alguma coisa?**
- **Sim → modal** (`dialog`/`alert-dialog`), porque decidir exige parar.
- **Não → toast** (`sonner`), porque avisar não precisa parar ninguém.
- **Confirmar que salvou não é decisão**: toast.

### Modal/dialog em vez de popup
Nunca use `window.open`, `alert()`, `confirm()` ou `prompt()` nem janelas popup do navegador (bloqueáveis e inacessíveis). Use `Dialog`/`AlertDialog` do shadcn, com foco preso, Esc e botão de fechar.

### Feedback inline x toast
Pergunta: a mensagem fala de **um item** ou da **página**?
- Fala de **um campo/item**: **inline**, colada nele, e **some quando o problema é corrigido**.
- Fala de **algo que acabou de acontecer na página** (salvou, enviou, falhou): **toast**, que **some sozinho**.

## 6. Carregamento: skeleton x spinner
Decida nesta ordem:
1. **A estrutura da página pode mudar conforme o estado carregado?** (ex.: blocos ocultos para não assinantes, seções condicionais) → **spinner**, porque um skeleton prometeria um formato que pode não vir.
2. Estrutura **não muda** e o que carrega é a **página inteira** → **skeleton** (`skeleton`), com o formato do conteúdo real e sem pulo de layout.
3. Carrega **um pedaço** da página, ou é a **ação de um botão** → **spinner** (no botão, seção 1).

## 7. Mensagens de erro e telas de erro

### Feedbacks de erro (toast, banner, dialog, alerta)
Exceto o erro **inline** de campo, todo feedback de erro tem:
- **Título**: o que aconteceu, explícito ("Não foi possível salvar as alterações").
- **Descrição breve com próximos passos** ("Sua conexão caiu. Verifique a internet e tente de novo.").
- Ação quando existir ("Tentar de novo"). Nada de "Erro", "Algo deu errado" ou códigos crus sozinhos.

### Telas de erro: sempre desenhe as cinco
Cada uma com **o que aconteceu (título)**, **descrição** e **próximos passos** (botão/link). Mesma identidade visual do site, sem culpar a pessoa.

| Código | O que aconteceu (título) | Descrição | Próximos passos |
|---|---|---|---|
| **404** | Página não encontrada | O endereço não existe ou a página foi movida. | Ir para a Home · Buscar · Ver mapa do site |
| **401** | Você precisa entrar | Sua sessão expirou ou esta página exige login. | Entrar (voltando para a página atual) · Criar conta |
| **403** | Sem permissão para acessar | Sua conta não tem acesso a este conteúdo. | Voltar · Trocar de conta · Pedir acesso ao responsável |
| **500** | Algo falhou do nosso lado | Não foi culpa sua. Já registramos o problema. | Tentar de novo · Voltar à Home · Contato com código de referência |
| **503** | Estamos fora do ar por um momento | Manutenção ou alta demanda. Volte em instantes. | Tentar de novo · Ver página de status · Prazo previsto, se houver |

Implemente as rotas e também o `ErrorBoundary`/rota de erro do roteador para 500, e trate respostas 401/403/503 da API.

## 8. Telas com conteúdo dinâmico
Listas, dashboards, feeds e tabelas são desenhados com os **quatro estados**: **cheio, vazio, carregando e erro** (ver `ux-checklist.md`). Se a estrutura puder mudar conforme os dados, aplique a regra de skeleton x spinner da seção 6.

## 9. Mobile
- **Nada estoura a largura.** Tabela e bloco de código **rolam dentro do próprio container** (`<div class="overflow-x-auto">` em volta; `max-w-full`; `min-w-0` em filhos de flex/grid), e a página nunca ganha scroll horizontal.
- **Área de toque de 44 px em todo ícone**, com **8 px de espaço** entre alvos vizinhos (`size-11` ou padding até 44 px, `gap-2`).
- **Corpo do texto nunca abaixo de 16 px, e os campos de formulário também** (`text-base` nos inputs; abaixo de 16 px o iOS dá zoom ao focar).
- **Ícone de filtro com rótulo ao lado** ("Filtrar"), porque tooltip não existe no celular.
- **Ação principal fixa no rodapé**, ao alcance do polegar (salvar, comprar, continuar): `sticky bottom-0` ou `fixed inset-x-0 bottom-0` com `pb-[env(safe-area-inset-bottom)]`, e espaço reservado no fim do conteúdo para não cobri-lo.
- **Quando o teclado sobe, role a página até o campo em foco** continuar visível (`scrollIntoView({ block: "center" })` no `focus`, `scroll-margin` nos campos, `dvh` e `visualViewport` para o rodapé fixo não ficar atrás do teclado).
- **Modal rola por dentro** quando não couber na altura (`max-h-[100dvh]`, conteúdo com `overflow-y-auto`), e o **botão de fechar fica sempre visível** (cabeçalho fixo do modal).
