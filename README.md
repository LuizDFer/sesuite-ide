# SESuite IDE — 0.7.0 alpha (experimental, refinamento visual)

O editor original do SESuite é o motor; o CodeMirror é a interface; a extensão conecta os dois. **Testada só em laboratório fictício. Ainda não homologada no SESuite real.** Roteiro: [HOMOLOGACAO.md](HOMOLOGACAO.md).

> A versão de homologação continua sendo a **0.6.2**, na branch `experimental/native-bridge-060`. Esta só muda aparência e interação; ponte, ativação, salvamento, rascunhos, captura e snippets são os mesmos.

## Interface (0.7)

- **Barra superior:** Funções à esquerda; Verificar erros, Salvar e Salvar e sair à direita. Um comando indisponível aparece esmaecido e não executa.
- **Linha de comandos:** Ctrl+K (ou Ctrl+Shift+P) abre a linha na parte de baixo; fora disso ela não existe na tela. A busca aceita trecho do nome, sem diferença de maiúsculas ou acentos. ↑/↓ alternam, → e Tab completam, Enter executa, Esc fecha. Com o campo vazio, Enter não faz nada.
- **Funções:** catálogo por categoria, ancorado à barra, navegável por setas.
- **Registro único:** barra, catálogo e linha de comandos usam a mesma lista (`commands` em `extension/editor.js`).
- **Ribbon original:** as funções não são lidas da ribbon. A estrutura real dela não é conhecida e o texto de um botão não informa parâmetros; o catálogo continua o estático, sem requisições.
- **Busca, ir para linha, erros e perguntas** ficam na mesma faixa inferior.
- **Tema:** Dracula é o padrão de quem nunca salvou preferências. Para quem já salvou, use Restaurar ou importe `themes/dracula.json` nas opções. Cores opcionais: `error`, `match` (ocorrências da palavra e resultados da busca, padrão `#3a3d4b`) e `matchActive` (resultado atual e parêntese correspondente, padrão `#5b5e70`). Seleção usa `selection` (`#44475a`). Temas antigos sem essas chaves continuam válidos e recebem os padrões; o ciano (`accent`) não é mais usado na interface; a chave continua aceita nos temas por compatibilidade, sem efeito visível. Fonte: `fontFamily` aceita só nomes de fontes instaladas no computador, separados por vírgula (ex.: `"JetBrains Mono, Consolas"`); nada é baixado, e a lista padrão fica como alternativa. Sem a chave, vale Consolas. `indentGuides` (padrão `true`) liga as guias de indentação, uma linha fina a cada nível de recuo.

## Ponte nativa (0.6)

- **Sincronização:** o que se digita vai para o textarea original depois de uma pausa curta; o que o SESuite muda aparece na IDE. Se os dois lados mudarem, ou se um diálogo falhar no meio, nada é sobrescrito: as duas versões ficam guardadas, os comandos são bloqueados e uma barra pergunta qual manter. A versão preterida continua no Ctrl+Z.
- **Confirmação:** antes de abrir diálogo, salvar ou verificar erros, a ponte espera a área de apresentação original mostrar exatamente a fórmula atual **e ter sido redesenhada depois da última escrita**. A comparação ignora só espaços sem significado: textos entre aspas, comentários, separação de palavras e quebras de linha precisam ser iguais. Se isso não acontecer, nenhum comando é acionado: a IDE fecha e o código fica no editor original.
- **Funções:** nomes de função ficam sublinhados. Clique, ou seleção + Enter, aciona o elemento original daquela ocorrência e abre o popup do próprio SESuite. A ocorrência é localizada pela posição no texto, então repetidas, aninhadas e movidas não se confundem. Se o elemento não for inequívoco, a IDE avisa e não clica. Cada pedido gera uma única ação nativa. Uma seleção que abrange várias funções não abre nenhuma.
- **Salvar, Salvar e sair, Verificar erros:** acionam os botões originais, encontrados pelo rótulo visível. Compilação, mensagens, contra-senha e gravação continuam sendo do SESuite.
- **Resultado do salvamento:** apertar o botão não conta como salvo. A IDE diferencia recusado, cancelado, sem resposta e respondido sem confirmação, e nunca repete o comando sozinha. Só trata como confirmado quando o SESuite recarrega a regra com o texto **integralmente idêntico**; se mudarem espaços ou linhas, pergunta qual manter.
- **Rascunho:** ao salvar ou fechar a janela com texto não confirmado, a IDE guarda o rascunho na memória da sessão do navegador (`storage.session`). Ele só é guardado e oferecido quando a regra está identificada por origem, `oidrevisionform`, `oidstructform` e `idfield` nos endereços do próprio editor, sem valores conflitantes entre frames; a aba também conta. Rascunho vazio é válido. Nada vai para disco ou rede; some quando o texto volta idêntico, você responde, a aba fecha, passam 8 horas, a autorização é removida ou o navegador fecha.
- **Abertura segura:** a IDE só cobre a tela se encontrar a apresentação da fórmula e o botão Salvar. Caso contrário o original fica intacto, o ícone mostra `ORIG` e as opções trazem um diagnóstico local (estrutura de elementos, sem o texto da regra nem valores de endereço).
- **Sem retorno manual:** não há botão de voltar ao original. O ícone, com a IDE aberta, só atualiza os dados do formulário.
- **Cobertura sem `showModal()`:** um diálogo modal deixa inerte o resto do documento, inclusive os popups internos do SESuite. A IDE usa `popover="manual"`, que fica por cima sem bloquear, e sai da frente enquanto um diálogo interno está aberto.

### Metadados e extensões antigas

Autocomplete (SESuite Autocomplete 0.2.0) e snippets `hide`, `show`, `disable`, `enable`, `require`, `load` (Smart Tools 0.5.0; em `campo:`, `show`, `disable` e `hide` agora geram a mesma linha das opções do autocomplete) usam um catálogo único, guardado só na sessão por origem e revisão.

- Sem domínio autorizado: usa apenas o que já está carregado na janela.
- Com domínio autorizado nas opções: pode fazer uma descoberta e uma exportação do formulário, no máximo uma vez por minuto por origem, com cache de 20 minutos. Digitar nunca gera requisição.
- **Desative o Autocomplete e o Smart Tools avulsos** ao testar a IDE, para não duplicar capturas.

### Fato, hipótese e o que falta confirmar

| Item | Situação |
| --- | --- |
| Área de edição atualiza a área de apresentação; existem Save, Save and exit e Check for errors | Documentado pela SoftExpert |
| Editor em `gn_editor`, com formulário próprio e gravação do código compilado | Visto no código público do sesuite-mcp |
| `preEditor_tx` é o campo de texto | Confirmado antes na instalação do usuário |
| A apresentação mostra o mesmo texto, com as mesmas linhas; só muda espaço sem significado | **Hipótese.** Se for falsa, a IDE não abre (`ORIG`); o diagnóstico informa `representacaoParecida` |
| Salvar recarrega a janela com a fórmula gravada | Visto no sesuite-mcp. Se for diferente, a IDE avisa que a gravação não foi confirmada |
| Funções aninhadas, como `DIA(HOJE())`, não compilam | Registrado no sesuite-mcp. Os testes de edição ainda as usam; a homologação usa variáveis intermediárias |
| Evento que atualiza a apresentação | **Desconhecido.** A ponte tenta teclas/input, change e blur, e confere o resultado na tela |
| Popup em janela ou camada interna; rótulos exatos dos botões; contra-senha | **Homologar** |

## Abertura automática opcional (0.5.5)

Nas opções da extensão, informe o endereço do SESuite e clique em **Autorizar e ativar**. O navegador pede acesso persistente apenas ao host escolhido; ele pode tecnicamente permitir acesso às páginas desse host, mas o script registrado roda somente nos caminhos do editor clássico, em janelas de regra com `classname=formeditor`. Reabra a regra. A IDE abre após o carregamento (com novas tentativas por até 15 segundos, para editores que surgem depois), se identificar um único editor com nome conhecido (`preEditor_tx`, `formula` ou `txformula`). Casos ambíguos ou outros layouts continuam no modo manual. Depois de salvar, a página do SESuite recarrega e a IDE abre de novo. Para desativar, use **Desativar e remover acesso** nas opções. Nenhuma permissão de site é concedida na instalação; o acesso também permite a captura de metadados descrita acima. O modo automático precisa de homologação no SESuite real.

## Ações editáveis (0.5.4)

- `enable` + Tab: exibe e habilita todos os fieldsets confirmados, sem alterar a obrigatoriedade dos campos.
- `require` + Tab: exibe, habilita e torna os campos dos fieldsets confirmados requeridos. Use somente onde essa obrigatoriedade é desejada.
- Ambos geram uma única atribuição por fieldset, concatenando ACAOITEMGRAFICO e ACAOGRUPO com E. Requerido e Recarregar ficam apenas em ACAOGRUPO.
- O autocomplete de ACAOGRUPO oferece as combinações editável requerido e editável não requerido; ACAOITEMGRAFICO oferece somente ações gráficas válidas. As funções individuais continuam independentes.
- Em fieldsets, `hide`, `disable` e `show` permanecem iguais. Nenhuma requisição ou permissão adicional.

## Janela da regra e contexto do formulário (0.5.3)

A extensão tenta ocupar a janela de regras inteira, incluindo a ribbon situada em um frame irmão, sem retirar nem modificar os comandos originais. O limite é o ancestral de mesma origem com caminho `generic/gn_editor`; a aplicação principal não é coberta por heurística.

`show` exige tabela, campos, vínculos de coluna e geometria confirmados. Além do designer parcial, a extensão aceita uma estrutura SEFORM completa já carregada e associada exatamente à revisão. Se não existir, use **Ctrl+K → Carregar contexto do formulário (SEFORM)** com um arquivo local autorizado. A leitura é local, não envia dados nem realiza exportações ou outras requisições. Sem metadados suficientes ou revisão confirmada, a geração continua bloqueada.

## Identificador do editor clássico (0.5.2)

A detecção reconhece agora `preEditor_tx` como nome ou ID exato do textarea original, além de `formula` e `txformula`. O identificador foi confirmado pelo usuário na instalação em que a detecção falhava. A alteração não introduz chamadas ao servidor nem permissões de host.

## Correção de ativação (0.5.1)

Na janela da regra, clique dentro do texto original e clique no ícone da IDE (ou use Ctrl+Shift+Y; confira o atalho em edge://extensions/shortcuts ou chrome://extensions/shortcuts). A detecção não exige mais o nome fixo do textarea nem a versão 1.0 do caminho do editor. Em uma janela não reconhecida, a seleção manual do textarea exige confirmação explícita e não importa metadados. A ausência de revisão ou catálogo não impede editar o texto. O indicador do ícone informa IDE (aberto), PAR (aberto sem dados do formulário), ORIG (original mantido), FOCO (clique no campo), AMB (ambíguo), OFF (cancelado) ou ERRO (falha); passe o mouse para a instrução. Não foram adicionadas permissões ou requisições.

## Experimentar em casa
Extraia o ZIP e abra `tests/lab.html` em Chrome/Edge. Este é um cenário fictício, sem conexão à empresa. Teste `hide`, `show`, `disable`, `enable`, `require` + Tab, Ctrl+K, Ctrl+S, Ctrl+Shift+S, navegação e autocomplete inline (setas cima/baixo, direita para completar). Clique em uma função ou selecione o nome e Enter para o diálogo simulado. Os salvamentos ficam somente na memória da página.

## Contexto local (0.5.0)
- Variáveis já definidas na regra, antes do cursor, são reconhecidas por nome e tipo básico; atribuições condicionais ambíguas não recebem tipos inventados. O preenchimento ACAO sugere variáveis, priorizando texto/data quando o catálogo identifica o campo.
- Se uma variável vem de ATIVIDADE('Identificador') ou ATIVIDADE('Nome'), a comparação SE sugere IDs ou nomes do modelo BPM associado à revisão exata. Gateways, filhos e identificadores ambíguos não são misturados.
- A captura experimental só aceita objetos do modelo já presentes na janela, com a forma documentada do PROCX e associação à revisão. Não foi homologada nos globais do BPM real. Se nada for encontrado, Ctrl+K > Carregar contexto BPM (PROCX) lê um arquivo autorizado localmente, no navegador, sem enviar dados. A leitura não executa objetos Java, só gzip + string JSON, com limites de tamanho. O editor de fórmulas do fluxograma em si ainda não foi identificado com segurança.
- Barra de menus mais compacta e opcional nas configurações. A paleta Ctrl+K continua acessível sem menu. Nenhuma permissão, dependência, arquivo de extensão ou requisição nova.
- Referências: [MCP: formato PROCX](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/formats/procx.py), [exportação](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/api.py) e [regras](https://github.com/brayanspagnol/sesuite-mcp/blob/main/docs/REGRAS.md). A exportação de processo é um job com várias chamadas; não é executada pela extensão.

## Autocomplete e indentação (0.4.0)
- Digite `SE` e veja o bloco completo, incluindo `FIM`, como ghost de múltiplas linhas. A prévia não faz parte da regra até aceitar.
- ↑/↓ percorrem opções se há alternativas reais; sem sugestão, voltam à navegação. → aceita. Tab aceita uma sugestão digitada/escolhida, expande snippets ou pula argumentos vazios/continuações opcionais. Ctrl+Espaço reexibe ou percorre sugestões; Ctrl+Shift+Espaço percorre no sentido inverso.
- Esc dispensa a sugestão naquele ponto até uma edição ou pedido explícito. Enter não aceita a sugestão. As preferências permitem desligar individualmente setas e Tab.
- As condições SE aceitam autocomplete contextual. Os três snippets em lote preservam a indentação da linha de inserção e são desfeitos em uma operação. Snippets em lote continuam expansões explícitas por Tab, sem grandes prévias sobre o restante da regra.
- Os testes visuais conferem a posição do FIM antes/depois da aceitação, além de ghost, cores, recolhimento e painéis nos três cenários. Nenhum arquivo novo na extensão ou requisição adicional.

## Polimento e testes visuais (0.3.3)
O indicador de bloco recolhido usa um elemento próprio em vez da aparência padrão do CodeMirror, com fundo transparente e sem borda. A busca, navegação e controles recebem estilos locais com prioridade explícita. O editor permanece na mesma janela e não modifica as regras ao recolher um bloco.
O tema de opções foi incorporado em `options.html`; o laboratório fictício agora é um único `tests/lab.html`. Os arquivos de resultados antigos foram removidos. A pasta `extension/` continua sendo a única necessária para instalar; Node/Python são usados apenas para desenvolvimento e testes.
O workflow Editor checks executa verificações de lógica, edição no Chromium e testes visuais com capturas nas configurações padrão, Dracula e janela compacta. Os testes visuais conferem estilos computados e a proporção de pixels claros no marcador. Consulte Actions para a execução e capturas do commit atual.

## Correção visual (0.3.2)
O marcador de bloco recolhido (`…`) usava o fundo claro padrão do CodeMirror. Agora é transparente, sem borda, com espaçamento e realce do tema ao passar o mouse, sem alterar o conteúdo da regra ou a ação de expandir. Os estilos dos componentes internos foram reunidos em `editorTheme` dentro de `extension/editor.js`: controles de busca, diálogo de ir para linha, botões, tooltips internos, ocorrências, seleção e parênteses seguem a paleta configurada. Tooltips do navegador e diálogos nativos do SESuite permanecem sob controle da interface original. Nenhuma dependência ou permissão nova.

## Bloco SE e tema Dracula (0.3.1)
Digite `SE` (ou `se`) sozinho em uma linha e pressione Tab: o editor insere `SE()`, uma linha indentada e `FIM`, com o cursor dentro dos parênteses. Um Tab no final da condição leva à linha vazia do corpo. A indentação externa é preservada. Se continuar digitando `SEN`, o autocomplete convencional de SENAO segue disponível; desde 0.4.0, o bloco SE aparece primeiro, com SENAO acessível pelas setas.

Tema clássico: importe `themes/dracula.json` nas configurações da extensão, clique em Salvar e reabra o editor. As cores de sintaxe usam a paleta oficial Dracula (https://draculatheme.com/spec); seleção, painéis, numeração e realces também são configuráveis. Temas antigos continuam aceitos. As novas opções são opcionais.

## Atalhos de edição (0.3)
| Atalho | Comando |
| --- | --- |
| Ctrl+D / Ctrl+Shift+L / Ctrl+F2 | Próxima ocorrência / todas as ocorrências / todas as ocorrências da palavra |
| Alt+clique / Ctrl+Alt+↑ / ↓ | Múltiplos cursores |
| Alt+↑ / ↓ | Mover linha |
| Shift+Alt+↑ / ↓ | Duplicar linha |
| Ctrl+Shift+K | Excluir linha |
| Ctrl+L | Selecionar linha |
| Ctrl+Enter | Inserir linha abaixo |
| Ctrl+] / Ctrl+[ | Aumentar / diminuir indentação |
| Shift+Alt+F | Formatar indentação da regra |
| Ctrl+/ | Alternar comentário de linha (//) |
| Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z | Desfazer / refazer |
| Ctrl+F / Ctrl+H | Localizar / substituir (faixa inferior compacta) |
| F3 / Shift+F3 | Próxima / anterior ocorrência da busca |
| Ctrl+G | Ir para linha |
| Ctrl+Shift+[ / Ctrl+Shift+] | Recolher / expandir bloco SE |
| Ctrl+Shift+P ou Ctrl+K | Linha de comandos |
| Ctrl+S / Ctrl+Shift+S | Salvar / salvar e sair, pelos botões originais |

Os comandos também podem ser encontrados na paleta; o navegador pode reservar atalhos como Ctrl+L e Ctrl+H. Mantidos Ctrl+K e Ctrl+Shift+S conforme o fluxo do SESuite, diferentes dos padrões do VS Code. Tab navega nos argumentos e expande snippets antes de indentar. A formatação altera somente espaços iniciais, usa quatro espaços, trata SE/SENAO/FIM e conserva o conteúdo de strings multilinha. Não valida a pseudolinguagem no compilador real. A busca usa o componente nativo do CodeMirror reposicionado e traduzido; não foi redesenhada integralmente. Referência: https://code.visualstudio.com/docs/reference/default-keybindings.

A validação da versão atual está em Actions. Testar manualmente no laboratório antes de usar esta alfa.

## Autocomplete por assinatura (0.2)
- Aceitar um nome de função com seta direita ou pela paleta insere a chamada completa com aspas, ponto e vírgula e parênteses; o cursor entra no primeiro argumento por preencher.
- Campo, fieldset e parâmetro simples avançam para o próximo slot ao aceitar. Ações e listas de campos permanecem no mesmo slot, com sugestões de combinações e vírgula automática. Tab/Shift+Tab navegam entre os slots, sem alterar os outros argumentos. Escape dispensa; Enter continua sendo quebra de linha.
- VALORCAMPO/VALORLISTA: tabela pré-preenchida apenas quando conhecida; coluna de lista limitada ao relacionamento escolhido. ACAO: nove posições fixas documentadas, indicação discreta da posição atual e slots adicionais vazios para valores de preenchimento. Esses valores ainda devem ser fornecidos pelo usuário. A extensão não valida as fórmulas no compilador real.
- `language.js` concentra assinaturas, categorias, conjuntos de ações e templates. O catálogo parcial continua conservador. Sem suporte a assinatura multilinha nesta versão; a escrita manual permanece possível.
- As assinaturas foram inferidas das referências públicas do MCP, e o laboratório verificou a edição e a integridade textual; as variações no SESuite instalado ainda exigem homologação.

## Instalação (somente homologação autorizada)
Em `edge://extensions` ou `chrome://extensions`, ative o modo de desenvolvedor e carregue a pasta `extension` sem pacote. Abra a regra e clique no ícone, ou autorize o endereço nas opções para abrir sozinha. Para desistir, desative a extensão e reabra a regra.

Permissões: activeTab, scripting e storage. O acesso persistente é opcional e só para o endereço aprovado. Nenhum código, token ou formulário sai do navegador; as requisições descritas acima vão somente ao próprio SESuite. O rascunho não sobrevive ao fechamento do navegador.

## Desenvolvimento
- `extension/` é a única pasta carregada pelo navegador: `activation.js` (detecção e abertura), `bridge.js` (ponte), `page.js` (clique no mundo da página), `editor.js` (interface), `capture.js` e `catalog.js` (metadados), `language.js` (autocomplete), `snippets.js` e opções.
- `src/codemirror.js`: entrada para gerar a biblioteca local; bundle pronto já incluído.
- `tests/`: simulador e testes. Sem material corporativo.
- `npm ci && npm run build && npm test`: bundle e testes de lógica. Com Playwright para Python: `tests/test_native.py` (ponte, extensão real sobre editor fictício), `tests/test_extension.py` (ativação), `tests/test_browser.py` e `tests/test_visual.py`. No Windows os dois primeiros usam o Edge instalado; para os outros, indique o navegador em `CHROMIUM_BIN`.

## Decisões
- CodeMirror 6 local, estilo discreto, ghost text, sem indicadores visuais de atalhos durante a edição; os comandos mostram atalhos na paleta.
- Bridge com estado único ativo, comparação do conteúdo antes de operações nativas, bloqueio de concorrência, confirmação pelo resultado na tela e nenhuma sobrescrita em divergência.
- `hide`/`disable`: todos os fieldsets confirmados, ações concatenadas com E. `show`: blocos SE separados, sem SENAO, NULO nem x=0; obrigatório confirmado (fgrequired=1) ou, na falta, até cinco campos do fieldset unidos por OU, com preferência por campo sobre lista, associação por geometria estrita, lista apenas com relacionamento e coluna exibida conhecidos. Sem garantia de que a obrigatoriedade está vigente em todas as atividades; campo automático não inferido. Fieldsets sem campo confirmado são listados e só os demais são gerados, após confirmação.
- Temas importáveis/exportáveis por JSON, numeração/inline/snippets configuráveis. Remapeamento de atalhos, catálogo completo de funções da ribbon e adaptação responsiva ainda não implementados.

## Referências técnicas
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/docs/REGRAS.md — assinaturas de funções, parâmetros de lista e sintaxe. O projeto documenta exigência de SENAO e RETORNO em seu ambiente; o padrão sem SENAO é a preferência e experiência do usuário e precisa de confirmação do compilador na instalação real. Snippets são fragmentos (não inserem RETORNO).
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/rules.py — editor clássico e sequência compilação/gravação, não utilizada diretamente pela extensão.
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/designer.py — cafeItems, fgrequired.
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/formulas.py — mapping de coluna, item e relacionamento de lista.
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/form_patch.py — geometria de caixas. Esta implementação usa inclusão integral e recusa sobreposição ambígua.
- https://codemirror.net/docs/ — biblioteca de edição. Dependências com versões fixadas e licenças em THIRD-PARTY-LICENSES.txt.

Consulte Actions para os resultados do commit e capturas visuais. Os testes não demonstram compatibilidade com uma instalação corporativa real nem medem tempo de resposta do servidor.
