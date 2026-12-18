# SESuite IDE — 0.5.5 alpha

Terceiro incremento experimental: atalhos e edição no padrão VS Code para Windows. **O laboratório é local, mas a extensão não está homologada no SESuite real. Não substituir a Smart Tools 0.3 em produção.**

## Abertura automática opcional (0.5.5)

Nas opções da extensão, informe o endereço do SESuite e clique em **Autorizar e ativar**. O navegador pede acesso persistente apenas ao host escolhido; ele pode tecnicamente permitir acesso às páginas desse host, mas o script registrado roda somente nos caminhos do editor clássico, em janelas de regra com `classname=formeditor`. Reabra a regra. A IDE abre uma vez após o carregamento, se identificar um único editor com nome conhecido (`preEditor_tx`, `formula` ou `txformula`). Casos ambíguos ou outros layouts continuam no modo manual. Retornar ao original não reabre a IDE até uma nova navegação. Para desativar, use **Desativar e remover acesso** nas opções. Nenhuma permissão de site é concedida na instalação; nenhuma requisição ao servidor é adicionada. O modo automático precisa de homologação no SESuite real.

## Ações editáveis (0.5.4)

- `enable` + Tab: exibe e habilita todos os fieldsets confirmados, sem alterar a obrigatoriedade dos campos.
- `require` + Tab: exibe, habilita e torna os campos dos fieldsets confirmados requeridos. Use somente onde essa obrigatoriedade é desejada.
- Ambos geram uma única atribuição por fieldset, concatenando ACAOITEMGRAFICO e ACAOGRUPO com E. Requerido e Recarregar ficam apenas em ACAOGRUPO.
- O autocomplete de ACAOGRUPO oferece as combinações editável requerido e editável não requerido; ACAOITEMGRAFICO oferece somente ações gráficas válidas. As funções individuais continuam independentes.
- `hide`, `disable` e `show` permanecem iguais. Nenhuma requisição ou permissão adicional.

## Janela da regra e contexto do formulário (0.5.3)

A extensão tenta ocupar a janela de regras inteira, incluindo a ribbon situada em um frame irmão, sem retirar nem modificar os comandos originais. Ao voltar ao original, o overlay é removido. O limite é o ancestral de mesma origem com caminho `generic/gn_editor`; a aplicação principal não é coberta por heurística.

`show` exige uma tabela, campos obrigatórios, vínculos de coluna e geometria confirmados. Além do designer parcial, a extensão aceita uma estrutura SEFORM completa já carregada e associada exatamente à revisão. Se não existir, use **Ctrl+K → Carregar contexto do formulário (SEFORM)** com um arquivo local autorizado. A leitura é local, não envia dados nem realiza exportações ou outras requisições. Sem metadados suficientes ou revisão confirmada, a geração continua bloqueada.

Os diálogos de funções nativos ainda não foram conectados (selecione uma função e Enter para consultar o aviso, ou volte ao editor original). Não simulamos o acionamento de um método desconhecido. A edição com diálogos simulados no laboratório não demonstra integração nativa.

## Identificador do editor clássico (0.5.2)

A detecção reconhece agora `preEditor_tx` como nome ou ID exato do textarea original, além de `formula` e `txformula`. O identificador foi confirmado pelo usuário na instalação em que a detecção falhava. A alteração não introduz chamadas ao servidor nem permissões de host.

## Correção de ativação (0.5.1)

Na janela da regra, clique dentro do texto original e clique no ícone da IDE (ou use Ctrl+Shift+Y; confira o atalho em edge://extensions/shortcuts ou chrome://extensions/shortcuts). A detecção não exige mais o nome fixo do textarea nem a versão 1.0 do caminho do editor. Em uma janela não reconhecida, a seleção manual do textarea exige confirmação explícita e não importa metadados. A ausência de revisão ou catálogo não impede editar o texto. O indicador do ícone informa IDE (aberto), FOCO (clique no campo), AMB (ambíguo), OFF (cancelado) ou ERRO (falha); passe o mouse para a instrução. Não foram adicionadas permissões ou requisições. A integração real ainda depende do teste autorizado no SESuite, e salvar/validar continua no editor original.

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
| Ctrl+F / Ctrl+H | Localizar / substituir (painel superior compacto) |
| F3 / Shift+F3 | Próxima / anterior ocorrência da busca |
| Ctrl+G | Ir para linha |
| Ctrl+Shift+[ / Ctrl+Shift+] | Recolher / expandir bloco SE |
| Ctrl+Shift+P ou Ctrl+K | Paleta de comandos |
| Ctrl+S / Ctrl+Shift+S | Salvar / salvar e sair (apenas no laboratório até homologação) |

Os comandos também podem ser encontrados na paleta; o navegador pode reservar atalhos como Ctrl+L e Ctrl+H. Mantidos Ctrl+K e Ctrl+Shift+S conforme o fluxo do SESuite, diferentes dos padrões do VS Code. Tab navega nos argumentos e expande snippets antes de indentar. A formatação altera somente espaços iniciais, usa quatro espaços, trata SE/SENAO/FIM e conserva o conteúdo de strings multilinha. Não valida a pseudolinguagem no compilador real. A busca usa o componente nativo do CodeMirror reposicionado e traduzido; não foi redesenhada integralmente. Referência: https://code.visualstudio.com/docs/reference/default-keybindings.

A validação da versão atual está em Actions. Testar manualmente no laboratório antes de usar esta alfa.

## Autocomplete por assinatura (0.2)
- Aceitar um nome de função com seta direita ou pela paleta insere a chamada completa com aspas, ponto e vírgula e parênteses; o cursor entra no primeiro argumento por preencher.
- Campo, fieldset e parâmetro simples avançam para o próximo slot ao aceitar. Ações e listas de campos permanecem no mesmo slot, com sugestões de combinações e vírgula automática. Tab/Shift+Tab navegam entre os slots, sem alterar os outros argumentos. Escape dispensa; Enter continua sendo quebra de linha.
- VALORCAMPO/VALORLISTA: tabela pré-preenchida apenas quando conhecida; coluna de lista limitada ao relacionamento escolhido. ACAO: nove posições fixas documentadas, indicação discreta da posição atual e slots adicionais vazios para valores de preenchimento. Esses valores ainda devem ser fornecidos pelo usuário. A extensão não valida as fórmulas no compilador real.
- `language.js` concentra assinaturas, categorias, conjuntos de ações e templates. O catálogo parcial continua conservador. Sem suporte a assinatura multilinha nesta versão; a escrita manual permanece possível.
- As assinaturas foram inferidas das referências públicas do MCP, e o laboratório verificou a edição e a integridade textual; as variações no SESuite instalado ainda exigem homologação.

## Extensão (somente ambiente de homologação autorizado)
Em Edge/Chrome, carregue a pasta `extension` como extensão sem pacote. Abra a regra clássica, clique no ícone uma vez (ou configure a abertura automática opcional acima). O modo experimental seleciona um textarea inequívoco em contexto reconhecido `formeditor`. Para um layout desconhecido, clique no textarea e confirme a seleção manual. Sem identificação ou confirmação, nada é substituído. Clique novamente ou use Arquivo → Voltar ao original para sincronizar o textarea e restaurar o editor; revise manualmente o conteúdo no original e use o salvamento original. Não se pressupõe que atualizar um textarea basta para compilar/salvar o estado interno, por isso salvar/validar/diálogos pelo IDE permanecem desativados em ambiente real até o adaptador ser homologado. Se a sincronização falhar, a IDE permanece aberta e o texto pode ser selecionado e copiado. Não há garantia de recuperação após encerramento forçado do navegador.

A instalação usa activeTab, scripting e storage (preferências); não solicita permissão obrigatória de host; abertura automática pede acesso opcional ao host específico escolhido. A captura experimental procura somente `cafeItems` já carregado na mesma origem e revisão. Ela pode obter fieldsets/ids gráficos, mas **não inventa tabela, coluna ou associação desconhecida**. Não executa fetch, exportação via servidor nem repetição; `show` recusa catálogo incompleto. Nenhum token, cookie, código ou formulário é enviado para fora/persistido pela extensão. As chamadas originais do SESuite podem continuar acontecendo quando o usuário usa a interface nativa. Não usar em produção sem permissão da TI e validação em uma regra descartável de homologação.

## Desenvolvimento
- `extension/`: 10 arquivos de implementação/configuração + licenças de dependências. Somente esta pasta é carregada pelo navegador.
- `src/codemirror.js`: entrada para gerar a biblioteca local; bundle pronto já incluído.
- `tests/`: simulador e testes. Sem material corporativo.
- `npm ci && npm run build && npm test`: reproduzir bundle/testes Node. Para teste browser, instalar Playwright Python com Chromium e rodar `python tests/test_browser.py`. Usar CHROMIUM_BIN para indicar navegador disponível. Sem dependências de execução remotas na extensão.

## Decisões
- CodeMirror 6 local, estilo discreto, ghost text, sem indicadores visuais de atalhos durante a edição; os comandos mostram atalhos na paleta.
- Bridge com estado único ativo, comparação do conteúdo antes de operações nativas, bloqueio de concorrência e retorno explícito.
- `hide`/`disable`: todos os fieldsets confirmados, ações concatenadas com E. `show`: blocos SE separados, sem SENAO, NULO nem x=0; obrigatório confirmado (fgrequired=1), preferência por campo sobre lista, associação por geometria estrita, lista apenas com relacionamento e coluna exibida conhecidos. Sem garantia de que a obrigatoriedade está vigente em todas as atividades; campo automático não inferido. Incompletude bloqueia todo o snippet.
- Sem snippet `load`: regra ainda será refinada em conjunto.
- Temas importáveis/exportáveis por JSON, numeração/inline/snippets configuráveis. Remapeamento de atalhos, catálogo completo de funções da ribbon, adaptação responsiva e integração nativa real ainda não implementados.

## Referências técnicas
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/docs/REGRAS.md — assinaturas de funções, parâmetros de lista e sintaxe. O projeto documenta exigência de SENAO e RETORNO em seu ambiente; o padrão sem SENAO é a preferência e experiência do usuário e precisa de confirmação do compilador na instalação real. Snippets são fragmentos (não inserem RETORNO).
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/rules.py — editor clássico e sequência compilação/gravação, não utilizada diretamente pela extensão.
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/designer.py — cafeItems, fgrequired.
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/formulas.py — mapping de coluna, item e relacionamento de lista.
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/form_patch.py — geometria de caixas. Esta implementação usa inclusão integral e recusa sobreposição ambígua.
- https://codemirror.net/docs/ — biblioteca de edição. Dependências com versões fixadas e licenças em THIRD-PARTY-LICENSES.txt.

Consulte Actions para os resultados do commit e capturas visuais. Os testes não demonstram compatibilidade com uma instalação corporativa real nem medem tempo de resposta do servidor.
