# Guia de UI/UX

Regras curtas para manter o Sweet Spot limpo e fácil de usar. Valem para qualquer tela nova ou mudança visual. Cada regra vem de uma referência conhecida (links no fim).

## O que a tela precisa responder

Quem abre o site quer saber três coisas, nesta ordem:

1. **Que jogo é?** Capa e título.
2. **Vale a pena?** Preço, desconto e se está no menor preço da história.
3. **Onde compro?** O botão da loja.

O resto (pontuação, notas, outras lojas, key shop) é apoio. Fica menor, mais apagado ou atrás de um clique.

## Regras

### 1. Só a informação necessária
Cada texto, selo e linha compete com o que importa (heurística 8 de Nielsen). Antes de adicionar algo, pergunte se alguém sente falta se sumir. Se não, não entra.
- Não explique o óbvio. "Promoções com menos desconto ficam de fora" embaixo de "Desconto mínimo" é ruído.
- Detalhe técnico (cache, variável de ambiente, fórmula) vai para tooltip ou para a gaveta de filtros, nunca no card.
- Escreva o dado de forma que dispense rótulo: "98%" com ícone de joinha em vez de "Steam: 98% de avaliações positivas".

### 2. Destaque tirando destaque
Para algo chamar atenção, apague o que está em volta em vez de aumentar o elemento (Refactoring UI).
- Hierarquia por **cor e peso**, não só por tamanho. Texto secundário usa `--muted`; texto principal usa `--text`.
- **Um** botão primário por card (comprar). As outras ações são fantasma ou só ícone.
- O lima (`--accent`) é para o que é ganho de preço ou ação principal: desconto, "Menor histórico", comprar, filtro ativo. Não use como decoração.

### 3. Ícones: convencionais e com nome acessível
Ícone sem texto só é entendido quando é um padrão conhecido (NN/g, Lei de Jakob).
- Pode usar só ícone para ações universais: buscar, fechar, link externo, grade/lista, ocultar (olho cortado), filtros (controles deslizantes).
- Ícone sozinho **sempre** leva `aria-label` e `title` com o nome da ação.
- Se o ícone não é óbvio, mantenha um rótulo curto ao lado. Ação importante e pouco comum ganha rótulo.
- Não invente ícone novo para conceito do app (pontuação, nota combinada). Use texto.
- Desenhe os ícones em SVG inline, traço de 1,7 px, com `currentColor`, para seguir a cor do texto.

### 4. Poucas escolhas à vista
O tempo de decisão cresce com o número de opções (Lei de Hick).
- Filtros que se mexem pouco (nota, desconto, lojas) ficam na gaveta. À vista ficam só os que se usam a toda hora: busca, gênero e modo de exibição.
- Chips de gênero: no máximo 8, os mais comuns da lista atual.
- Um ponto no botão de filtros avisa quando há filtro fora do padrão, para ninguém se perder.

### 5. Alvos grandes e perto
Alvo maior e mais próximo é mais rápido de acertar (Lei de Fitts).
- Área de toque de pelo menos 36 px (`min-height: 2.25rem`), 44 px no celular quando der.
- A capa inteira também abre a loja.
- Ações do card ficam sempre no mesmo lugar, no rodapé, alinhadas entre cards.

### 6. Padrões que a pessoa já conhece
As pessoas passam a maior parte do tempo em outros sites (Lei de Jakob). Siga o que lojas de jogos já fazem: capa no topo, desconto no canto em verde, preço antigo riscado, busca no cabeçalho, gaveta lateral para filtros, `/` para focar a busca.

### 7. Consistência entre cards
Mesma ordem, mesmo espaçamento e mesmo lugar para cada coisa em todos os cards. Elemento que nem todo jogo tem (outras lojas, key shop) aparece numa linha própria, que some inteira quando vazia, sem deixar buraco.

### 8. Estado sempre visível
Carregando, erro, lista velha, filtro ativo e item oculto têm sinal claro: barra de progresso, aviso com "Tentar de novo", toast com "Desfazer". Tudo que aparece ou some é animado, rápido (150 a 300 ms), e respeita `prefers-reduced-motion`.

### 9. Texto
- pt-BR simples, frases curtas, voz ativa.
- Botões dizem o que fazem ("Restaurar padrão", "Mostrar de novo").
- Números alinhados usam `font-variant-numeric: tabular-nums` e a fonte mono.

## Checklist antes de dar por feito

- [ ] Dá para tirar alguma linha ou palavra sem perder sentido?
- [ ] Só uma coisa chama mais atenção em cada card?
- [ ] Todo botão só-ícone tem `aria-label` e `title`?
- [ ] Funciona em 375 px sem rolagem lateral?
- [ ] Os estados de carregando, vazio e erro estão bons?

## Referências

- Nielsen Norman Group: [Aesthetic and Minimalist Design](https://www.nngroup.com/articles/aesthetic-minimalist-design/) (heurística 8)
- Nielsen Norman Group: [Icon Usability](https://www.nngroup.com/articles/icon-usability/)
- Jon Yablonski: [Laws of UX](https://lawsofux.com/) (Hick, Fitts, Jakob)
- Adam Wathan e Steve Schoger: [7 Practical Tips for Cheating at Design](https://medium.com/refactoring-ui/7-practical-tips-for-cheating-at-design-40c736799886) (Refactoring UI)
