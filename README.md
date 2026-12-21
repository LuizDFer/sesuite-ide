# SESuite IDE 0.8.4

Extensão para Chrome e Edge que troca a área de edição de regras do SESuite por um editor CodeMirror. O SESuite continua sendo o motor: diálogos, compilação, verificação de erros e gravação são dele. A extensão só conecta os dois.

Homologação em andamento no SESuite real: [HOMOLOGACAO.md](HOMOLOGACAO.md). A versão 0.7.0, homologada até aqui, fica preservada na branch `experimental/visual-070` como referência de recuperação.

## Instalação

1. Use a pasta `extension/` do repositório ou o pacote `sesuite-ide-0.8.4.zip`, que é a mesma pasta compactada (extraia antes).
2. Em `chrome://extensions` ou `edge://extensions`, ative o modo de desenvolvedor e clique em **Carregar sem compactação**, escolhendo a pasta extraída.
3. Abra uma regra e clique no ícone da extensão (ou Ctrl+Shift+Y). Para abrir sozinha, informe o endereço do SESuite nas opções e clique em **Autorizar e ativar**.

Desative as extensões avulsas SESuite Autocomplete e Smart Tools: a IDE já inclui as duas.

Permissões: `activeTab`, `scripting` e `storage`. O acesso persistente é opcional e só ao endereço autorizado. Nenhum código, token ou formulário sai do navegador; as únicas requisições vão ao próprio SESuite, para ler os metadados do formulário.

Para voltar ao editor original, desative a extensão e reabra a regra.

## Uso

| Atalho | Comando |
| --- | --- |
| Ctrl+K ou Ctrl+Shift+P | Linha de comandos, na parte de baixo |
| Ctrl+S / Ctrl+Shift+S | Salvar / salvar e sair, pelos botões originais |
| Ctrl+F / Ctrl+H | Localizar / substituir (faixa inferior) |
| F3 / Shift+F3 | Próxima / anterior ocorrência da busca |
| Ctrl+G | Ir para linha |
| Ctrl+D / Ctrl+Shift+L / Ctrl+F2 | Próxima ocorrência / todas / todas da palavra |
| Alt+clique / Ctrl+Alt+↑ / ↓ | Múltiplos cursores |
| Alt+↑ / ↓ · Shift+Alt+↑ / ↓ | Mover · duplicar linha |
| Ctrl+Shift+K · Ctrl+L · Ctrl+Enter | Excluir · selecionar · inserir linha abaixo |
| Ctrl+] / Ctrl+[ | Aumentar / diminuir indentação |
| Shift+Alt+F | Formatar indentação (4 espaços; SE, SENAO, FIM) |
| Ctrl+/ | Comentário de linha |
| Ctrl+Shift+[ / ] | Recolher / expandir bloco SE |
| Ctrl+Z / Ctrl+Y | Desfazer / refazer |

- **Autocomplete:** a sugestão aparece em cinza à frente do cursor. ↑/↓ alternam, → ou Tab aceitam, Esc dispensa. Aceitar uma função insere a chamada completa com o cursor no primeiro argumento; Tab passa ao próximo. Dentro dos argumentos aparecem fieldsets, campos, ações e combinações prontas do formulário capturado; em `SE(ativ = '`, as atividades do processo. Uma variável ou palavra-chave já digitada por inteiro nunca é trocada por outra coisa.
- **Snippets:** `SE` + Tab cria o bloco. `hide`, `show`, `disable`, `enable`, `require`, `value`, `filled` e `load` + Tab geram as regras de fieldsets a partir do formulário capturado.
- **Funções:** nomes de função ficam sublinhados. Um clique, ou a seleção do nome e Enter, aciona o elemento original daquela ocorrência e abre o diálogo do próprio SESuite. Cada pedido gera uma única ação nativa.
- **Catálogo:** botão Funções na barra superior, por categoria.

## Tema

Dracula é o padrão. Nas opções há cores, fonte e tamanho, e o tema pode ser importado ou exportado em JSON (`themes/dracula.json` é o modelo).

- Cores: `background`, `foreground`, `keyword`, `function`, `string`, `comment`, `number`, `surface`, `selection`, `gutter`, `error`, `match` (ocorrências e resultados da busca) e `matchActive` (resultado atual e parêntese correspondente). `accent` ainda é aceita, sem efeito visível.
- `fontFamily`: só nomes de fontes instaladas, separados por vírgula. Nada é baixado. Padrão: Consolas.
- `fontSize` (11 a 25), `indentGuides` (guias de indentação, padrão ligado), `lines`, `menu`, `autocomplete`, `snippets`, `arrowSuggestions`, `rightAccept`, `tabAccept`.

Temas antigos continuam válidos: chave ausente ou inválida recebe o padrão.

## Como a IDE trabalha com o SESuite

- **Abertura automática:** autorizada uma vez por domínio nas opções; o endereço fica só no navegador (`chrome.storage.local`). A cada início do navegador, recarga ou atualização da extensão, o registro é refeito a partir dessa configuração, se a permissão continuar concedida. Revogada no navegador, o registro sai e as opções avisam. A janela da regra é reconhecida pelo endereço do editor (`gn_editor`, `classname=formeditor`) ou, em popup, nova guia ou frame com outro endereço, pelo campo original `preEditor_tx`. Onde a IDE já abriu fora do endereço do editor, o caminho (sem domínio nem parâmetros) fica guardado no navegador para cobrir a janela desde o início na próxima vez. Outras páginas do mesmo domínio não são alteradas.
- **Abertura:** a IDE só cobre a janela se encontrar a apresentação da fórmula e o botão Salvar. Caso contrário o original fica intacto, o ícone mostra `ORIG` e as opções trazem um diagnóstico local, sem o texto da regra.
- **Transição:** na abertura automática, a janela da regra mostra só a cor de fundo do tema até a IDE ficar pronta, inclusive os framesets que só emolduram a regra (onde fica a ribbon). É CSS aplicado aos documentos, sem elemento novo e sem bloquear cliques. O fundo continua entre uma tentativa e outra e sai quando a IDE assume. Se a IDE não puder assumir (sem as partes do editor original, ou ambígua), o fundo sai depois de 8 s com a página carregada, porque o SESuite pode montar ribbon e apresentação depois do carregamento; sai também ao fim das tentativas, se a extensão não responder ou, por segurança, em 20 s. Nesses casos o editor original volta a aparecer.
- **Diálogos internos:** a IDE dá lugar ao fundo do tema e o diálogo original aparece por cima, por um recorte do tamanho dele na cobertura. Ao fechar o diálogo, a IDE volta sozinha. Se um painel do SESuite ficar aberto sem ser diálogo, clicar no fundo volta à IDE. Pop-ups em janela própria e alertas do navegador já aparecem por cima e não mudam nada.
- **Cobertura:** `popover="manual"` na camada superior do navegador. Não usa `showModal()`, que deixaria inertes os diálogos do SESuite. Teclas digitadas na IDE não chegam aos atalhos da página.
- **Sincronização:** o texto vai para o campo original depois de uma pausa curta; o que o SESuite muda aparece na IDE. Antes de abrir diálogo, salvar ou verificar erros, a ponte confere que a apresentação original mostra exatamente a fórmula atual. Se os dois lados mudarem, nada é sobrescrito: as duas versões ficam guardadas e uma barra pergunta qual manter.
- **Salvamento:** apertar o botão não conta como salvo. A IDE distingue recusado, cancelado, sem resposta e confirmado, e nunca repete o comando sozinha. Só confirma quando o SESuite recarrega a regra com o texto idêntico.
- **Rascunho:** texto não confirmado fica na memória da sessão do navegador, por aba e regra identificada, por até 8 horas. Não sobrevive ao fechamento do navegador.
- **Falhas:** qualquer erro na montagem desfaz tudo e devolve o editor original.
- **Campos do `show`:** só entra campo com uso confirmado no layout atual e fieldset confirmado. Com o designer da mesma revisão aberto, ele é o layout atual: o que só existe no export salvo (removido durante o desenvolvimento) fica no catálogo para `filled` e autocomplete, mas não é escolhido; fieldset removido não serve de moldura. Atributo da tabela sem componente não é campo do formulário. O fieldset de um campo vem primeiro da estrutura (referência de pai entre itens, no designer ou no export, conferida como árvore até um fieldset; fieldsets aninhados contam do mais próximo ao mais externo) e só sem estrutura da posição; em formulário responsivo a posição não é usada. Sem candidato confiável, o fieldset é apontado e nada é inventado. Oculto (no desenho ou por regra) não é removido. A ordem continua: obrigatório de executor, solicitante, data ou hora; outro obrigatório; lista obrigatória; até cinco campos com `OU`.
- **Cache do formulário:** só o export obtido pela rede fica guardado (20 min por revisão). O designer e os metadados já carregados na janela são relidos a cada abertura, sem requisição. Se o formulário for salvo em outra janela, clique no ícone para capturar de novo.

### Fato e hipótese

| Item | Situação |
| --- | --- |
| Área de edição atualiza a apresentação; existem Salvar, Salvar e sair e Verificar erros | Documentado pela SoftExpert |
| `preEditor_tx` é o campo de texto | Confirmado na instalação do usuário |
| A apresentação mostra o mesmo texto; só muda espaço sem significado | Hipótese. Se falhar, a IDE não abre (`ORIG`) |
| Evento que atualiza a apresentação | Desconhecido. A ponte tenta teclas, input, change e blur e confere na tela |
| Salvar recarrega a janela com a fórmula gravada | Visto no sesuite-mcp; confirmar na homologação |
| Propriedade que liga campo ao fieldset no designer e no export | Desconhecida. A IDE procura referências entre itens (objeto, OID, elemento na página) e só as aceita se formarem uma árvore até um fieldset; sem isso usa a posição |
| `fgresponsiveform` marca o formulário responsivo | Hipótese (nome do parâmetro de descoberta). Se não for, um responsivo sem estrutura usa a posição |
| `cafeItems` traz todos os componentes do layout aberto | Hipótese. Se faltar algum, ele não entra no `show` (segue disponível em `filled`) |

## Desenvolvimento

- `extension/`: tudo o que o navegador carrega. `activation.js` (detecção e abertura), `auto.js` (abertura automática), `bridge.js` (ponte com o editor original), `page.js` (clique no mundo da página), `editor.js` (interface), `language.js` (autocomplete), `snippets.js`, `capture.js` e `catalog.js` (metadados do formulário e do processo), `codemirror.js` (biblioteca gerada), opções e licenças de terceiros.
- `src/codemirror.js`: entrada do `npm run build`, que gera `extension/codemirror.js`.
- `tests/`: laboratório fictício (`lab.html`, `native_lab.py`) e testes. Sem material corporativo.
- `npm ci && npm test`: testes de lógica. Com Playwright para Python: `tests/test_native.py` (extensão real sobre um editor fictício), `tests/test_extension.py` (ativação e opções), `tests/test_browser.py`, `tests/test_visual.py` e `tests/test_transition.py` (filma o que o navegador pinta nas transições, com tema escuro e claro; o editor fictício é pintado de magenta e qualquer quadro com essa cor falha; precisa de Pillow e NumPy). Indique o navegador em `CHROMIUM_BIN` se necessário.
- Pacote: compacte só o conteúdo de `extension/`.

## Histórico

- **0.8.4:** `show` só escolhe campos com uso confirmado no layout atual e fieldset confirmado pela estrutura; campos removidos na mesma revisão saem na hora, sem nova requisição.
- **0.8.3:** não desiste enquanto o SESuite ainda pode estar montando o editor depois do carregamento; teste de transições independente do tema; CI também nas branches de trabalho.
- **0.8.2:** o fundo do tema não sai entre tentativas; começa antes da primeira pintura; cobre popup, nova guia e frameset fora do endereço do editor; desistência rápida quando a IDE não pode assumir; testes que filmam as transições.
- **0.8.1:** abertura automática não se perde ao reiniciar o navegador ou recarregar a extensão; reconhece a regra em popup, nova guia e frame pelo campo `preEditor_tx`; não depende do fim do carregamento da página; revogação remove o registro.
- **0.8.0:** fundo do tema na abertura e durante diálogos internos; documentação e versão consolidadas.
- **0.7.0:** identidade visual (busca compacta, cores neutras, fonte pelo tema, guias de indentação); correções de autocomplete (variável e operador `E` preservados) e de indentação de `SE … FIM` numa linha; Ctrl+K rápido em páginas pesadas; painel ao lado do popup não trava mais a IDE.
- **0.6:** ponte nativa (sincronização conferida na tela, diálogos e salvamento originais, rascunho).
- **0.5:** abertura automática, captura de formulário e processo, snippets.
- **0.2 a 0.4:** autocomplete por assinatura, bloco SE, atalhos, tema Dracula.

## Referências

- [sesuite-mcp: regras](https://github.com/brayanspagnol/sesuite-mcp/blob/main/docs/REGRAS.md), [PROCX](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/formats/procx.py) e [designer](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/designer.py): assinaturas, formatos e estrutura usados como referência.
- [CodeMirror](https://codemirror.net/docs/): biblioteca de edição, com versões fixadas e licenças em `extension/THIRD-PARTY-LICENSES.txt`.

Os testes rodam num laboratório fictício: não comprovam compatibilidade com uma instalação real nem medem o tempo de resposta do servidor.
