# Homologação no SESuite — 0.8.4

Cerca de 45 minutos. A 0.7.0 (`experimental/visual-070`) passou pelos itens já testados no SESuite real sem problemas relatados; a 0.8.0 muda só a transição visual (seção E) e a documentação. Repita os itens 1 a 7 e faça a seção E. A 0.8.1 muda a abertura automática e o reconhecimento da janela (seção F); a 0.8.2 e a 0.8.3, a cobertura nas transições (seção G); a 0.8.4, os campos do `show` (seção H). Use um **formulário e uma regra descartáveis**, em ambiente autorizado. Guarde antes uma cópia do texto da regra.

## Preparar

1. Desative as extensões SESuite Autocomplete e Smart Tools avulsas.
2. Carregue a pasta `extension` em `edge://extensions` (modo de desenvolvedor, "Carregar sem pacote"). A versão deve ser a do `manifest.json`: 0.8.4 nesta branch (0.8.0 na `main`; 0.8.1 em `claude/wonderful-planck-pbtdj3`). Para voltar à anterior, carregue a pasta `extension` da branch `experimental/visual-070` (0.7.0).
3. Regra de teste, trocando `fdTeste` por um fieldset do formulário. Não use funções aninhadas, como `DIA(HOJE())`: o sesuite-mcp registra que elas não compilam.

```
// nota  com dois espaços
hj = HOJE()
d = DIA(hj)
x = ACAOGRUPO('fdTeste';'Exibir';'')
x = ACAOGRUPO('fdTeste';'Exibir';'')
RETORNO VERDADEIRO
```

## A. Decisivos, nesta ordem

Pare no primeiro que falhar: os seguintes dependem dele.

| # | Ação | Esperado | Resultado |
| --- | --- | --- | --- |
| 1 | Abrir a regra e clicar no ícone | IDE cobre a janela **inteira**, ribbon incluída; ícone `IDE` ou `PAR` | |
| 2 | Digitar uma linha `// teste` e clicar na **segunda** `ACAOGRUPO` | **Um** popup original, com os dados da segunda | |
| 3 | Cancelar o popup | Nada muda; a edição e o cursor voltam | |
| 4 | Clicar de novo, mudar a ação e confirmar | Só a segunda linha muda na IDE | |
| 5 | Ctrl+S | A janela recarrega e a IDE (se automática) diz que voltou "com o texto enviado". Barra sobre espaços ou linhas: o SESuite mudou o texto; anote o que mudou | |
| 6 | Fechar e reabrir a regra **com a extensão desativada** | Texto idêntico, inclusive os dois espaços do comentário; uma única gravação | |
| 7 | Executar o formulário | A regra funciona: foi compilada, não só gravada | |

O item 6 decide a integridade. Se o texto voltar diferente, interrompa e não use a IDE em regras reais.

## B. Diálogos

| # | Ação | Esperado | Resultado |
| --- | --- | --- | --- |
| 8 | Selecionar `HOJE` e teclar Enter; depois clicar em `DIA` | Cada um abre a própria função | |
| 9 | Selecionar duas linhas inteiras e teclar Enter | Enter normal: substitui a seleção, nenhum popup | |
| 10 | Mover uma linha com Alt+↑ e clicar na função dela | Abre a ocorrência movida | |
| 11 | Fechar o popup pelo X | Igual a cancelar | |
| 12 | Bloquear pop-ups do site e clicar em uma função | Aviso de bloqueio; nada muda | |

## C. Salvamento

| # | Ação | Esperado | Resultado |
| --- | --- | --- | --- |
| 13 | Ctrl+K, "Verificar erros", com a regra certa e depois com `x = ERRO(` | Mensagem do próprio SESuite | |
| 14 | Ctrl+S com a regra errada | Recusa do SESuite; a IDE não diz que salvou; o texto continua na tela | |
| 15 | Editar e tentar fechar a janela sem salvar | O navegador pede confirmação | |
| 16 | Se houver confirmação ou contra-senha ao salvar, cancelar | Nada é gravado e o texto continua na IDE | |
| 17 | Ctrl+Shift+S | Salva e fecha | |

## D. Abertura e edição

| # | Ação | Esperado | Resultado |
| --- | --- | --- | --- |
| 18 | Redimensionar, maximizar e usar zoom de 80% e 150% | Nenhuma parte da ribbon aparece | |
| 19 | Autorizar o endereço nas opções e reabrir a regra | Abre sozinha; reabre depois de salvar | |
| 20 | `hide`, `show`, `disable`, `enable`, `require`, `load` + Tab; autocomplete com setas e → | Como nas extensões atuais | |
| 21 | `show campo:<coluna>` + Tab | `ACAO` com Desabilitar, Não requerido, Exibir e Recarregar; confirmar que é a regra desejada | |
| 22 | Abrir a maior regra disponível (só cópia) e clicar em uma função | Digitação fluida; anotar a demora do popup | |
| 23 | Na maior regra, Ctrl+K e digitar "verificar" letra por letra | Cada letra aparece na hora, sem travar | |
| 24 | Abrir o popup de uma função e deixá-lo aberto por um minuto; depois confirmar | A IDE espera o tempo que for e volta com a alteração | |
| 25 | Se ao clicar em uma função surgir, além do popup, algum painel ou barra que fica na tela, fechar o popup | A IDE volta sozinha. Se não voltar, clique no fundo e anote o painel | |

## E. Transição visual (novo na 0.8.0)

| # | Ação | Esperado | Resultado |
| --- | --- | --- | --- |
| 26 | Com a abertura automática ativa, reabrir a regra | Só a cor de fundo do tema até a IDE aparecer; o editor original não pisca | |
| 27 | Salvar (a janela recarrega) | Fundo do tema durante a recarga e a IDE de volta, sem o original | |
| 28 | Abrir uma função cujo diálogo seja **interno** (dentro da página, não janela) | Fundo do tema e o diálogo original por cima, clicável; nada do editor original visível | |
| 29 | Arrastar ou redimensionar esse diálogo, se o SESuite permitir | O diálogo continua inteiro visível acompanhando o movimento | |
| 30 | Confirmar ou cancelar o diálogo | A IDE volta sozinha com o resultado | |
| 31 | Abrir uma regra que a IDE não reconheça (ou com a extensão sem permissão) | Em até alguns segundos o editor original aparece normalmente | |

Se algum diálogo aparecer cortado ou atrás do fundo, anote o tipo (janela, camada na página, frame) e volte para a 0.7.0.

## F. Abertura automática e janelas (novo na 0.8.1)

Autorize o endereço uma vez nas opções antes de começar.

| # | Ação | Esperado | Resultado |
| --- | --- | --- | --- |
| 32 | Abrir uma regra pelo caminho normal | Abre sozinha, sem clicar no ícone | |
| 33 | Abrir uma regra que o SESuite mostra em popup separado | Abre sozinha no popup | |
| 34 | Abrir uma regra em nova guia (Ctrl+clique ou menu do navegador, se existir) | Abre sozinha na guia | |
| 35 | Regra dentro de frame ou iframe de outra tela | Abre só no frame da regra; a tela em volta fica como está | |
| 36 | Salvar (a janela recarrega) | A IDE volta sozinha | |
| 37 | Fechar e reabrir o Edge; abrir uma regra | Abre sozinha, sem autorizar de novo | |
| 38 | Recarregar a extensão em `edge://extensions`; abrir uma regra | Abre sozinha, sem autorizar de novo | |
| 39 | Abrir outras telas do SESuite (listas, formulários comuns) | Nada muda nelas | |
| 40 | Em `edge://extensions` → Detalhes → Acesso ao site, escolher "Ao clicar"; abrir uma regra | Não abre sozinha; o ícone continua funcionando; as opções dizem que o acesso foi removido | |
| 41 | Voltar a autorizar nas opções | Pede a permissão uma vez e volta a abrir sozinha | |

Se uma janela de regra não abrir sozinha, anote como ela foi aberta (popup, guia, frame) e o que o ícone mostra ao passar o mouse.

## G. Cobertura nas transições (novo na 0.8.2 e 0.8.3)

Em todos os itens, o editor original e a ribbon não podem aparecer nem por um instante. Se aparecerem, anote o item e em que momento (abrindo, entre a abertura e a IDE, no diálogo, depois de salvar).

| # | Ação | Esperado | Resultado |
| --- | --- | --- | --- |
| 42 | Abrir várias regras seguidas, inclusive a maior disponível | Fundo do tema e depois a IDE | |
| 43 | Abrir uma regra com a rede lenta (ou logo depois de entrar no SESuite) | Fundo do tema pelo tempo que for preciso, depois a IDE | |
| 44 | Regra em popup e em nova guia, duas vezes cada | Fundo do tema e a IDE; na segunda vez também | |
| 45 | Diálogo interno de função: abrir, confirmar, abrir, cancelar | Só o diálogo sobre o fundo; ao fechar, a IDE | |
| 46 | Diálogo em janela própria: abrir e confirmar | A IDE continua atrás; ao fechar, a IDE com a alteração | |
| 47 | Ctrl+S (a janela recarrega), três vezes | Fundo do tema até a IDE voltar | |
| 48 | Uma tela do SESuite que não é regra | Aparece normalmente, sem fundo | |
| 49 | Abrir uma regra logo depois de entrar no SESuite (cache vazio) | Fundo do tema até a IDE; o original não aparece mesmo se a ribbon demorar a montar | |

## H. Campos do show (novo na 0.8.4)

Use um formulário descartável com dois fieldsets, um deles dentro do outro, e o designer aberto. Em cada item, digite `show` + Tab e confira os campos escolhidos.

| # | Ação | Esperado | Resultado |
| --- | --- | --- | --- |
| 50 | Formulário sem alterações | Só campos visíveis no layout, cada um no seu fieldset | |
| 51 | Remover do layout um campo obrigatório (não salvar o formulário) e abrir a regra de novo | O campo removido não aparece; `filled` ainda o oferece | |
| 52 | Mover um campo para outro fieldset (mesma revisão) | O campo passa a contar no novo fieldset | |
| 53 | Fieldset dentro de fieldset | O de fora prefere o campo direto; o de dentro, o seu | |
| 54 | Campo oculto por regra ou no desenho | Continua no catálogo; não é tratado como removido | |
| 55 | Formulário responsivo | Campos no fieldset certo, ou o fieldset apontado como sem campo; nunca de outro fieldset | |
| 56 | Fieldset só com atributos que não estão no layout | Aviso de fieldset sem campo válido, sem regra inventada | |

Se algum campo vier de outro fieldset ou um campo do layout ficar de fora, anote o item e os IDs envolvidos.

## Se aparecer uma barra com duas opções

A IDE e o SESuite ficaram com textos diferentes. Os dois estão guardados. Anote o que fez antes, copie o seu texto por garantia e escolha.

## Se o ícone mostrar ORIG

O editor original foi mantido de propósito. Passe o mouse no ícone para ver o que não foi identificado. Nas opções, **Diagnóstico local → Copiar** traz apenas nomes de elementos, eventos e caminhos. Revise o texto antes de compartilhar: nomes de elementos da instalação aparecem nele.

## Anotar

- Evento que atualizou a apresentação (campo `evento` do diagnóstico) e a estrutura de frames (campo `janela`).
- O popup abre em outra janela ou dentro da página?
- Salvar recarrega a janela? O SESuite muda o texto ao gravar (espaços, maiúsculas)?
- O endereço do editor traz `oidrevisionform`, `oidstructform` e `idfield` (campo `parametros` do diagnóstico), inclusive depois de salvar? Sem os três, não há recuperação de rascunho nem aviso de gravação confirmada.
- Há pedido de contra-senha ao salvar?
- Rótulos exatos de Salvar e Verificar erros, se não forem encontrados.
