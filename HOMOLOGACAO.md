# Homologação no SESuite — 21/12/2026

Cerca de 45 minutos. Use um **formulário e uma regra descartáveis**, em ambiente autorizado. Guarde antes uma cópia do texto da regra.

## Preparar

1. Desative as extensões SESuite Autocomplete e Smart Tools avulsas.
2. Carregue a pasta `extension` em `edge://extensions` (modo de desenvolvedor, "Carregar sem pacote"). A versão deve ser a do `manifest.json` da branch homologada: 0.6.2 em `experimental/native-bridge-060`, 0.7.0 em `experimental/visual-070` (mesma ponte, com o refinamento visual).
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
| 25 | Se ao clicar em uma função surgir, além do popup, algum painel ou barra que fica na tela, fechar o popup | A IDE volta sozinha. Se não voltar, clique no campo de texto original e anote o painel | |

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
