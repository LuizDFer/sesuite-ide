# SESuite IDE — 0.2.0 alpha

Segundo incremento experimental: autocomplete por assinatura. **O laboratório é funcional, mas a extensão não está homologada no SESuite real. Não substituir a Smart Tools 0.3 em produção.**

## Experimentar em casa
Extraia o ZIP e abra `tests/lab.html` em Chrome/Edge. Este é um cenário fictício, sem conexão à empresa. Teste `hide`, `show`, `disable` + Tab, Ctrl+K, Ctrl+S, Ctrl+Shift+S, navegação e autocomplete inline (setas cima/baixo, direita para completar). Clique em uma função ou selecione o nome e Enter para o diálogo simulado. Os salvamentos ficam somente na memória da página.

## Autocomplete por assinatura (0.2)
- Aceitar um nome de função com seta direita ou pela paleta insere a chamada completa com aspas, ponto e vírgula e parênteses; o cursor entra no primeiro argumento por preencher.
- Campo, fieldset e parâmetro simples avançam para o próximo slot ao aceitar. Ações e listas de campos permanecem no mesmo slot, com sugestões de combinações e vírgula automática. Tab/Shift+Tab navegam entre os slots, sem alterar os outros argumentos. Escape dispensa; Enter continua sendo quebra de linha.
- VALORCAMPO/VALORLISTA: tabela pré-preenchida apenas quando conhecida; coluna de lista limitada ao relacionamento escolhido. ACAO: nove posições fixas documentadas, indicação discreta da posição atual e slots adicionais vazios para valores de preenchimento. Esses valores ainda devem ser fornecidos pelo usuário. A extensão não valida as fórmulas no compilador real.
- `language.js` concentra assinaturas, categorias, conjuntos de ações e templates. O catálogo parcial continua conservador. Sem suporte a assinatura multilinha nesta versão; a escrita manual permanece possível.
- As assinaturas foram inferidas das referências públicas do MCP, e o laboratório verificou a edição e a integridade textual; as variações no SESuite instalado ainda exigem homologação.

## Extensão (somente ambiente de homologação autorizado)
Em Edge/Chrome, carregue a pasta `extension` como extensão sem pacote. Abra a regra clássica, clique no ícone uma vez. O modo experimental só ativa em um frame inequivocamente identificado por URL de editor `formeditor`, revisão e textarea com nome/id `formula` ou `txformula`. Se a identificação falhar, nada é substituído. Clique novamente ou use Arquivo → Voltar ao original para sincronizar o textarea e restaurar o editor; revise manualmente o conteúdo no original e use o salvamento original. Não se pressupõe que atualizar um textarea basta para compilar/salvar o estado interno, por isso salvar/validar/diálogos pelo IDE permanecem desativados em ambiente real até o adaptador ser homologado. Se a sincronização falhar, a IDE permanece aberta e o texto pode ser selecionado e copiado. Não há garantia de recuperação após encerramento forçado do navegador.

A instalação usa activeTab, scripting e storage (preferências); não solicita permissão global de host. A captura experimental procura somente `cafeItems` já carregado na mesma origem e revisão. Ela pode obter fieldsets/ids gráficos, mas **não inventa tabela, coluna ou associação desconhecida**. Não executa fetch, exportação via servidor nem repetição; `show` recusa catálogo incompleto. Nenhum token, cookie, código ou formulário é enviado para fora/persistido pela extensão. As chamadas originais do SESuite podem continuar acontecendo quando o usuário usa a interface nativa. Não usar em produção sem permissão da TI e validação em uma regra descartável de homologação.

## Desenvolvimento
- `extension/`: 10 arquivos de implementação/configuração + licenças de dependências. Somente esta pasta é carregada pelo navegador.
- `src/codemirror.js`: entrada para gerar a biblioteca local; bundle pronto já incluído.
- `tests/`: simulador e testes. Sem material corporativo.
- `npm ci && npm run build && npm test`: reproduzir bundle/testes Node. Para teste browser, instalar Playwright Python com Chromium e rodar `python tests/test_browser.py`. Usar CHROMIUM_BIN para indicar navegador disponível. Sem dependências de execução remotas na extensão.

## Decisões
- CodeMirror 6 local, estilo discreto, ghost text, sem indicadores visuais de atalhos.
- Bridge com estado único ativo, comparação do conteúdo antes de operações nativas, bloqueio de concorrência e retorno explícito.
- `hide`/`disable`: todos os fieldsets confirmados, ações concatenadas com E. `show`: blocos SE separados, sem SENAO, NULO nem x=0; obrigatório confirmado (fgrequired=1), preferência por campo sobre lista, associação por geometria estrita, lista apenas com relacionamento e coluna exibida conhecidos. Sem garantia de que a obrigatoriedade está vigente em todas as atividades; campo automático não inferido. Incompletude bloqueia todo o snippet.
- Sem snippet `load`: regra ainda será refinada em conjunto.
- Temas importáveis/exportáveis por JSON, numeração/inline/snippets configuráveis. Remapeamento de atalhos, catálogo completo de funções da ribbon, ativação automática, adaptação responsiva e integração nativa real ainda não implementados.

## Referências técnicas
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/docs/REGRAS.md — assinaturas de funções, parâmetros de lista e sintaxe. O projeto documenta exigência de SENAO e RETORNO em seu ambiente; o padrão sem SENAO é a preferência e experiência do usuário e precisa de confirmação do compilador na instalação real. Snippets são fragmentos (não inserem RETORNO).
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/rules.py — editor clássico e sequência compilação/gravação, não utilizada diretamente pela extensão.
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/designer.py — cafeItems, fgrequired.
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/formulas.py — mapping de coluna, item e relacionamento de lista.
- https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/form_patch.py — geometria de caixas. Esta implementação usa inclusão integral e recusa sobreposição ambígua.
- https://codemirror.net/docs/ — biblioteca de edição. Dependências com versões fixadas e licenças em THIRD-PARTY-LICENSES.txt.

Confira core-results.txt e browser-results.txt em tests/ para resultados executados localmente. Os testes não demonstram compatibilidade com uma instalação corporativa real nem medem tempo de resposta do servidor.
