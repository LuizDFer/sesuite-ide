# Homologação no SESuite — 21/12/2026

Cerca de 30 minutos. Use um **formulário e uma regra descartáveis**, em ambiente autorizado. Guarde antes uma cópia do texto da regra.

## Preparar

1. Desative as extensões SESuite Autocomplete e Smart Tools avulsas.
2. Carregue a pasta `extension` em `edge://extensions` (modo de desenvolvedor, "Carregar sem pacote").
3. Regra de teste, trocando `fdTeste` por um fieldset do formulário:

```
x = ACAOGRUPO('fdTeste';'Exibir';'')
x = ACAOGRUPO('fdTeste';'Exibir';'')
d = DIA(HOJE())
RETORNO VERDADEIRO
```

## Testar, nesta ordem

Pare no primeiro item de 1 a 4 que falhar: os seguintes dependem dele.

| # | Ação | Esperado | Resultado |
| --- | --- | --- | --- |
| 1 | Abrir a regra e clicar no ícone | IDE cobre a janela; ícone `IDE` ou `PAR` | |
| 2 | Digitar uma linha `// teste` e clicar na **segunda** `ACAOGRUPO` | Popup original, com os dados da segunda | |
| 3 | Cancelar o popup | Nada muda; a edição volta | |
| 4 | Clicar de novo, mudar a ação e confirmar | Só a segunda linha muda na IDE | |
| 5 | Selecionar `HOJE` e teclar Enter; depois clicar em `DIA` | Cada um abre a própria função | |
| 6 | Mover uma linha com Alt+↑ e clicar na função dela | Abre a ocorrência movida | |
| 7 | Ctrl+K, "Verificar erros", com a regra certa e depois com um erro proposital | Mensagem do próprio SESuite | |
| 8 | Ctrl+S, fechar e reabrir a regra **com a extensão desativada** | Texto idêntico, uma única gravação | |
| 9 | Executar o formulário | A regra funciona: foi compilada, não só gravada | |
| 10 | `hide`, `show`, `disable`, `enable`, `require`, `load` + Tab; autocomplete com setas e → | Igual às extensões atuais | |
| 11 | Autorizar o endereço nas opções e reabrir a regra | Abre sozinha; reabre depois de salvar | |

O item 8 decide a integridade. Se o texto voltar diferente, interrompa e não use a IDE em regras reais.

## Se o ícone mostrar ORIG

O editor original foi mantido de propósito. Passe o mouse no ícone para ver o que não foi identificado. Nas opções, **Diagnóstico local → Copiar** traz apenas nomes de elementos, eventos e caminhos. Revise o texto antes de compartilhar: nomes de elementos da instalação aparecem nele.

## Anotar

- Evento que atualizou a apresentação (campo `evento` do diagnóstico).
- O popup abre em outra janela ou dentro da página?
- Há pedido de contra-senha ao salvar?
- Rótulos exatos de Salvar e Verificar erros, se não forem encontrados.
