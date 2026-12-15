# Animação: Motion + GSAP + Lenis

## Quem faz o quê
- **Motion**: entrada/saída (`AnimatePresence`), `layout`/`layoutId`, hover/tap/drag, `whileInView` simples, variantes e stagger de componente.
- **GSAP + ScrollTrigger**: pin de seção, scrub atrelado ao scroll, horizontal scroll, timelines coreografadas com vários elementos.
- **Lenis**: só suaviza o scroll. Não anima elementos.
- Regra: um elemento é animado por **um** sistema. Se o GSAP controla `transform` de um card, o Motion não toca nesse card.

## Princípios
- Anime `transform` e `opacity`. Evite `width`, `height`, `top`, `left`, `box-shadow` em loop.
- Durações: micro-interações 120–200 ms; entradas 400–700 ms; nunca passe de ~1 s sem motivo.
- Easing: use curvas de desaceleração (`power3.out`, `easeOut`, `cubic-bezier(0.16,1,0.3,1)`). Evite `linear` e bounce, salvo intenção clara.
- Stagger curto (40–90 ms) e poucos elementos. Revelar 30 itens em cascata é ruído.
- Animação de entrada deve acontecer **uma vez** (`once: true`).
- Sempre respeite `prefers-reduced-motion`: sem movimento, só fade ou nada.
- Conteúdo nunca pode ficar invisível se o JS falhar ou a animação não disparar; prefira definir o estado inicial via `gsap.from` / `initial` do Motion, não via CSS `opacity: 0` fixo.

## Lenis + GSAP (provider)
`src/components/smooth-scroll.tsx`:
```tsx
import { useEffect, type ReactNode } from "react"
import Lenis from "lenis"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"

gsap.registerPlugin(ScrollTrigger)

export function SmoothScroll({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    const lenis = new Lenis({ autoRaf: false, anchors: true })
    lenis.on("scroll", ScrollTrigger.update)

    const tick = (time: number) => lenis.raf(time * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)

    return () => {
      gsap.ticker.remove(tick)
      lenis.destroy()
    }
  }, [])

  return <>{children}</>
}
```
Use em `main.tsx`: `<SmoothScroll><App /></SmoothScroll>`, e importe `lenis/dist/lenis.css` uma vez.

Sem GSAP no projeto, o pacote `lenis/react` (`ReactLenis`, `useLenis`) é uma alternativa; confira a documentação atual.

### Lenis: cuidados
- Modais, drawers e áreas com scroll interno: adicione `data-lenis-prevent` ao elemento, ou chame `lenis.stop()` ao abrir e `lenis.start()` ao fechar.
- Links âncora: use a opção `anchors: true` ou `lenis.scrollTo("#id", { offset: -80 })` (compense header fixo).
- Smooth scroll não é para todo projeto: em dashboards e apps densos, deixe o scroll nativo.
- Se o scroll "pula" ou duplica, há dois loops de `raf` rodando; mantenha só o do ticker do GSAP.

## GSAP com React
Sempre `useGSAP`, com `scope`, para limpar tudo no unmount e em StrictMode.

```tsx
import { useRef } from "react"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import { useGSAP } from "@gsap/react"

gsap.registerPlugin(useGSAP, ScrollTrigger)

export function Features() {
  const root = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-reveal]", {
          y: 28,
          opacity: 0,
          duration: 0.7,
          ease: "power3.out",
          stagger: 0.08,
          scrollTrigger: { trigger: root.current, start: "top 75%", once: true },
        })
      })
    },
    { scope: root },
  )

  return (
    <section ref={root} className="py-section">
      <h2 data-reveal>…</h2>
      <p data-reveal>…</p>
    </section>
  )
}
```

Scrub / pin (use com moderação, e teste em mobile):
```tsx
useGSAP(() => {
  const tl = gsap.timeline({
    scrollTrigger: { trigger: root.current, start: "top top", end: "+=150%", scrub: true, pin: true },
  })
  tl.to("[data-step='1']", { opacity: 1 }).to("[data-step='2']", { opacity: 1 })
}, { scope: root })
```
- Seletores sempre dentro do `scope` (strings de seletor ficam limitadas ao ref).
- Depois de carregar imagens/fontes que mudam o layout: `ScrollTrigger.refresh()`.
- Em mobile, considere desativar pin/scrub via `gsap.matchMedia()` com `(min-width: 768px)`.

## Motion (Framer Motion)
Config global de acessibilidade:
```tsx
import { MotionConfig } from "motion/react"

<MotionConfig reducedMotion="user">
  <App />
</MotionConfig>
```

Entrada em viewport:
```tsx
import { motion } from "motion/react"

<motion.div
  initial={{ opacity: 0, y: 24 }}
  whileInView={{ opacity: 1, y: 0 }}
  viewport={{ once: true, margin: "-80px" }}
  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
/>
```

Stagger com variantes:
```tsx
const list = { show: { transition: { staggerChildren: 0.07 } } }
const item = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0 } }

<motion.ul variants={list} initial="hidden" whileInView="show" viewport={{ once: true }}>
  {items.map((i) => <motion.li key={i.id} variants={item}>{i.label}</motion.li>)}
</motion.ul>
```

Saída de elementos e troca de estado:
```tsx
import { AnimatePresence, motion } from "motion/react"

<AnimatePresence mode="wait">
  {open && (
    <motion.div key="panel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} />
  )}
</AnimatePresence>
```

Micro-interação de botão (sutil):
```tsx
<motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }} transition={{ duration: 0.15 }} />
```
Com shadcn, use `motion.create(Button)` ou envolva com `asChild`; não reescreva o Button.

## Padrões que funcionam
- Hero: título entra por linhas/palavras (curto), imagem ou visual com leve movimento; nada mais.
- Seções: um único padrão de revelação reaproveitado em todo o site (consistência > variedade).
- Navbar: muda de fundo/borda após pequeno scroll; não esconda e mostre toda hora.
- Números/contadores: anime só ao entrar na viewport e exiba o valor final no HTML para leitores de tela.
- Hover de cards: elevação sutil ou mudança de borda/cor; não escale cards grandes.

## Checklist de motion
- [ ] Nenhum elemento animado por Motion e GSAP ao mesmo tempo
- [ ] `prefers-reduced-motion` tratado (Lenis, GSAP e Motion)
- [ ] `useGSAP` com `scope`, sem vazamento de ScrollTrigger
- [ ] Só `transform`/`opacity`; sem layout thrashing
- [ ] Modais e áreas com scroll interno funcionam com Lenis
- [ ] Testado em mobile e com throttle de CPU
